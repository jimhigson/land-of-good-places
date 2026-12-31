/**
 * **`check:library` — the Library is solid, walkable, lit, and nobody can get
 * stuck in it** (#716, part 2 of epic #714).
 *
 * ```
 * pnpm run check:library
 * LIBRARY_CHECK_REMOVE='stack-2-3' pnpm run check:library    # take a room solid out: must go red
 * LIBRARY_CHECK_OPEN_SHELL=1 pnpm run check:library          # take the drawn building's one solid out (#891): FACADE and STEPS must go red
 * LIBRARY_CHECK_MUTATE=lamps-out pnpm run check:library       # the floor lamps and the den's bookcase lamps give no light: LAMPS must go red
 * LIBRARY_CHECK_DARK=1 pnpm run check:library                # the room's fill and key turned off: must go red
 * LIBRARY_CHECK_MUTATE=faces-upside-down pnpm run check:library  # the creatures' faces flipped: must go red
 * LIBRARY_CHECK_MUTATE=shift-books pnpm run check:library   # expect slot i to hold BOOKS[i+1]: must go red, naming the books
 * LIBRARY_CHECK_REMOVE='bookcase north-2' pnpm run check:library  # a readable book's case not solid: REACHABILITY must go red
 * LIBRARY_CHECK_MUTATE=block-walk pnpm run check:library      # a wall across the real child's way in: must go red
 * LIBRARY_CHECK_MUTATE=block-route pnpm run check:library     # a disc on Lark's way to the rug: KIDS must go red naming the leg
 * LIBRARY_CHECK_REMOVE='den wall (west)' pnpm run check:library  # a wall of the secret den out: DEN WALLS must go red
 * LIBRARY_CHECK_REMOVE='the secret shelf' pnpm run check:library  # the shelf's moving solid out: the den is reachable, must go red
 * LIBRARY_CHECK_MUTATE=no-lintel pnpm run check:library       # the lintel over the den's doorway out: LINTEL must go red
 * LIBRARY_CHECK_REMOVE='the owl' pnpm run check:library       # the owl's solid out: OWL must go red (her middle is reachable)
 * LIBRARY_CHECK_MUTATE=card-twice pnpm run check:library      # a second card given through the non-idempotent door: CARD must go red
 * LIBRARY_CHECK_MUTATE=fixed-hysteresis pnpm run check:library  # the selection's band a fixed 0.6 m (before #734): SHELF WALK's arrivals must go red
 * LIBRARY_CHECK_MUTATE=no-hysteresis pnpm run check:library  # no band at all: SHELF WALK's sway midway must go red (flicker)
 * LIBRARY_CHECK_MUTATE=tap-loses pnpm run check:library      # a tap dropped while proximity holds anything else (before #734): SHELF WALK's taps must go red
 * LIBRARY_CHECK_MUTATE=no-glance pnpm run check:library      # the owl's glance at her book never wired (main before it): FOUND FROM THE DESK must go red, book by book
 * LIBRARY_CHECK_MUTATE=glance-stays pnpm run check:library   # the glance's focus kept after it lets go: RECOMMEND's "the camera comes home" must go red
 * LIBRARY_CHECK_MUTATE=seal-den pnpm run check:library        # a wall across the doorway once the leaf has landed: SECRET SHELF's open fills must go red
 * LIBRARY_CHECK_MUTATE=open-leaf-hollow pnpm run check:library  # the leaf's moving solid out once it has landed open: its middle is reachable, must go red
 * LIBRARY_CHECK_REMOVE='dragon' pnpm run check:library        # the baby dragon and its nest not solid: CREATURES must go red
 * LIBRARY_CHECK_REMOVE='cat' pnpm run check:library           # the library cat and her pile not solid: CREATURES must go red
 * LIBRARY_CHECK_REMOVE='the baby dragon' pnpm run check:library  # the dragon alone not solid, its nest still there: CREATURES must go red
 * LIBRARY_CHECK_REMOVE='the library cat' pnpm run check:library  # the cat alone not solid, her pile still there: CREATURES must go red
 * LIBRARY_CHECK_MUTATE=wide-creature-tops pnpm run check:library  # the dragon's and the cat's hulls made boxes (flat tops): a jump lands her on one, must go red
 * LIBRARY_CHECK_REMOVE='den wall (north)' pnpm run check:library  # the den's north wall's solid out: THE DEN, DRAWN and DEN WALLS must go red
 * LIBRARY_CHECK_MUTATE=undrawn-den-wall pnpm run check:library  # the Artist's north wall taken out of the drawn den: THE DEN, DRAWN must go red
 * LIBRARY_CHECK_MUTATE=resident-in-den pnpm run check:library  # a waypoint at the den's middle in a child's circuit: KIDS' den avoidance must go red
 * LIBRARY_CHECK_MUTATE=no-story-camera pnpm run check:library      # story time's camera never wired (main before it): STORY CAMERA must go red
 * LIBRARY_CHECK_MUTATE=story-camera-stays pnpm run check:library   # its focus kept after it lets go: STORY CAMERA's "home" must go red
 * LIBRARY_CHECK_MUTATE=story-camera-low pnpm run check:library     # an eye straight behind her at 2.5 m: STORY CAMERA's occlusion must go red (the control)
 * LIBRARY_CHECK_MUTATE=story-camera-waits pnpm run check:library   # the camera only once the owl reads (before 26 Oct): STORY CAMERA's "down the moment she sits" must go red
 * LIBRARY_CHECK_MUTATE=story-breath-off pnpm run check:library     # the camera held dead still (`IsoCamera.breath` still): STORY CAMERA's breathing floor must go red
 * LIBRARY_CHECK_MUTATE=story-breath-wild pnpm run check:library    # the breath ten times over: STORY CAMERA's breathing ceiling must go red
 * LIBRARY_CHECK_MUTATE=owl-no-fade pnpm run check:library          # the owl never fades at the lens (before 11 Nov): STORY CAMERA's "never over the screen" must go red
 * LIBRARY_CHECK_MUTATE=owl-book-late pnpm run check:library       # her book a line behind her: THE OWL'S BOOK must go red
 * LIBRARY_CHECK_MUTATE=nav-whole-rebuilds pnpm run check:library  # every collider change rebuilds the lattice whole (before step 1 of the 120 fps plan): NAV REBUILDS must go red
 * LIBRARY_CHECK_MUTATE=nav-short-patch pnpm run check:library     # patches cut to the change's bare footprint: NAV REBUILDS' whole-vs-patched proof must go red
 * LIBRARY_CHECK_MUTATE=story-stage-as-it-was pnpm run check:library  # the stand-ins as they happened to be (before 26 Oct): STORY CAMERA's "the same stage at every sit" must go red
 * LIBRARY_CHECK_MUTATE=no-step-aside pnpm run check:library      # her pets never step aside for a child (before #891's crowd rule): "every child sat" must go red, Juno and Lark NEVER
 * ```
 *
 * `LIBRARY_CHECK_MUTATE` is the one allow-list of this check's own mutations
 * (see {@link MUTATIONS}); an unknown value throws, and a known one no clause
 * in this build arms fails the run rather than passing it.
 *
 * Built on the real `World` (`park-harness.mts`), so every number is measured
 * off the colliders, surfaces and lights the game registers, never off a
 * description of them — `check-reptile-house.mts` is the shape this copies.
 * In order, **with a control on every instrument before it is trusted**
 * (CLAUDE.md: two agents got clean, decisive, entirely wrong answers from flood
 * fills that were measuring the wrong thing):
 *
 *  1. CONTROL — the fill instrument sees a sealed pocket (a pen of four walls
 *     in an empty room of its own) and floods an empty room; built with both
 *     shells, the room's and the secret den's (#719), and nothing in the den's
 *     doorway, it walks into the den — so the den is in its domain, and a den
 *     spot it does not reach later is one it looked for.
 *  2. CONTROL on the real room — a disc dropped on the desk's front stand makes
 *     the fill call that keep-out unreachable; taken back out, reachable again.
 *  3. REACHABILITY — from the arrival, at her radius: every keep-out
 *     (`libraryKeepOuts`), the exit band, and no clear cell on the plate left
 *     unreached (a pocket she could be stuck in). Every stack's and the desk's
 *     middle is NOT reached (they are solid). With the secret shelf shut, every
 *     `den` keep-out is NOT reached, and the one pocket is the den
 *     (`libraryDenContains`): any other is a child stuck.
 *  4. AISLES — a player disc swept along every `LIBRARY_AISLES` polyline.
 *  5. MARCHED — a player-sized body marched at every bookcase, the desk and
 *     every chair from sixteen bearings, at 5 cm and at the sprint stride, and
 *     at the room's four walls: the body's edge never gets into a drawn box
 *     past the corner rounding its capsules leave. Every box is the **model's**
 *     drawn footprint (`libraryAssets.ts`), never the collider's own. Then
 *     DEN WALLS — bodies in the den marched at its three walls never leave it
 *     but by its doorway — THE DEN, DRAWN — the den is the Artist's Blender
 *     kit, every drawn wall stands on its body (solid just behind its drawn
 *     face, clear just in front), the lintel inside its band, the floor slab
 *     the room's paint and under her feet, every niche book behind a wall's
 *     face and the lanterns out of every reach — and LINTEL — a flier over the
 *     shut secret shelf stops at the lintel, at every height, and with the
 *     shelf's colliders out a walker passes under it.
 *  6. LANDING — her feet, asked the way `Player` asks them
 *     (`CharacterBody`), find every solid's top under them everywhere
 *     across its drawn footprint (the chairs, the desk, the bins, the
 *     cushions, the lamps); the control: just outside the footprint, the
 *     floor.
 *  7. FACADE — the building marched at from forty-eight bearings at both
 *     strides: nothing gets inside the cella but through the doorway, nothing
 *     into a column, the deepest reading reported per outside corner; marches
 *     square at the plinth's sides and back stop at its drawn edge; marches
 *     sideways in the recess stay in the doorway; and a sprinter through the
 *     door stops on the door leaves, inside the band.
 *  8. STEPS — up the steps across the whole front, between and beside the
 *     columns: wherever she stands over the drawn stone, her feet are on it.
 *  9. DOORS — both ways, on the real `Library`: the door link stands her on the
 *     doormat; a sprint stride across the front band enters at the arrival,
 *     clear of the exit band; a stride across the exit band leaves onto clear
 *     ground on the doormat, clear of the front band; `/library` enters from
 *     inside too.
 * 10. FADE — standing behind a stack, the stack fades; standing in the open
 *     central aisle (the control), nothing does.
 * 11. LIGHT — no light is black or off, the pools are within the budget, the
 *     floor's own small lift is asserted to be under `PALETTE.ink` (so it
 *     cannot pass the room by itself), and the darkest patch of floor — the
 *     room's lights plus that lift — renders brighter than ink, the secret
 *     den's floor too; with a control — the same floor under a near-dark rig
 *     goes below it.
 * 12. READABLE — the readable books (#718), one per `BOOKS` entry: their
 *     slots' shelves within her reach; slot `i` holds `BOOKS[i]` and is of
 *     that book's kind (the picture books' twelve, then the big readers'
 *     shelf), counted from `BOOKS`, never typed; one `library.book.<id>` mesh
 *     each, in its own slot (by index), wholly inside its case's drawn box, on
 *     its board, in its cover's paint; a Read zone each, inside only and never
 *     while she rides, stood at its slot's stand, whose chip opens its own
 *     book through the attached opener; and a stack's book fading with it.
 *     REACHABILITY also asserts every readable book is out of her walk.
 * 13. PAINTED FACES — the owl's, the dragon's and the cat's faces (#718, #719),
 *     on freshly built creatures: each head's UVs read against its own
 *     texture's flip, the canvas row falling as the head rises, and the eyes
 *     above the mouth (the owl's, above her beak).
 * 14. WITH A REAL CHILD — from here on a real `Player`, stepped the game's way
 *     and steered by the stick ({@link RealChild}): from the arrival, she walks
 *     into the room on the floor. Parts 4 and 5 add their clauses to it.
 * 15. OWL, CARD, RECOMMEND, SHUSH — the owl librarian (#718, plan Step 6), on
 *     the real child: her solid is a disc of her measured reach the fill does
 *     not get into and a body marched at her does not get into; coming in
 *     without a card she is invited over; quiet at the desk the owl blinks and
 *     never holds a blink; stood either side of her the head turns to face
 *     her, measured off the head's own axis. The card is hers on the press,
 *     once, through four lines and a wing flap; pressed again the owl names
 *     the first unread book of her one seeded order, which glows on its shelf
 *     until read and says "Read me!"; a sprint held gets a "Shhh!" with no
 *     penalty, a walk never does (the control), a jump does, and mid-script
 *     only her wing answers.
 * 16. SIT (#718, the story cushions) and KIDS (#718, the library's three
 *     children: their routes swept, their stroll inside and freeze outside,
 *     and the story-time rehearsal — summoned, sat, furniture to the player,
 *     dismissed).
 * 17. SHELF WALK (QA, PR #734) — the big readers' shelf, six books 0.6 m
 *     apart, walked the way QA walked it: one continuous session, a real
 *     `Selection` wired as `Game` wires it, E through the InputSystem's own
 *     key listener and `InteractRouter`. Every arrival on a stand opens that
 *     stand's book — walked north, walked back south, come from the aisle,
 *     and stood on link after link — a tap on a neighbour's book selects it
 *     and E opens it, and a sway midway between two stands never changes the
 *     selection (no flicker). Its three mutations put back each half of the
 *     old rule.
 * 18. SECRET SHELF, GUARD, FRESH VISIT (#719, plan Step 12) — the real child
 *     presses **Pull the book!** at the pull stand: the gold book slides out,
 *     the leaf swings monotonically to π/2 in 1.8–2.0 s with the shut
 *     collider holding to the last frame, and open, the fill reaches every
 *     keep-out (the den's included) with zero pockets, the den is leavable, the
 *     open leaf is solid and landable, the walls hold in room ∪ den, a walker
 *     passes under the lintel, the swing sweeps no other solid, and the west
 *     wall and the leaf fade while she is in the den. Found in the den with the
 *     leaf shut, the guard opens it in one frame; a link into the den opens it
 *     in the same call; and out through the door and back in from the park,
 *     the leaf is shut and the den sealed again.
 * 19. CREATURES (#719, plan Step 13) — the baby dragon on its nest of books
 *     and the library cat on her pile: four bodies, each in its own shape,
 *     every drawn point of each inside its body at rest and on every frame of
 *     its life; the dragon's and the cat's tops too narrow for her feet; their
 *     middles unreached and each marched at from sixteen bearings (the nest
 *     and the pile from the floor, the dragon and the cat from up on them);
 *     and the real child's jumps at both, standing by and from a sprint,
 *     never stand her on either, never wedge her and never leave her in the
 *     air. The Dragon friend card on meeting it, with a control; its hello,
 *     then "Hello again" on a visit after; Say hi's answers and one discovery;
 *     the idle puff (with a vacuity guard), the belly's glow up and back, the
 *     warm sprites, and the head turning to her side. The cat: Pet the cat!
 *     twitches her ears, lifts her face, makes her happy and then asleep,
 *     purrs, and a second press inside the guard changes nothing.
 * 20. THE DEN AT STORY TIME (#719, the join) — a story called with her in the
 *     den is read to its end and the clock counts there; a jump and a sprint
 *     in the den never get a "Shhh!" (CONTROL: the same jump in the room does).
 * 21. THE OWL'S BOOK — she holds it open while she reads, at the page she is on;
 *     the camera comes in to it now and then, all of it on screen on a laptop and
 *     a phone, and lets go when she gets up. Its painting needs a screen, so the
 *     book here is a stand-in of the same size.
 *
 * **One seed, and why that is the whole of it.** The reading room stands at its
 * own origin, built from `layout.ts`'s tables and the kit's meshes, and nothing
 * about it depends on the park's seed — so one seed measures it completely.
 * The exterior *does* change with the seed (where the plot is, how the ground
 * falls under it, how far the building leans): this check measures it on the
 * canonical seed, and `test/procgen/invariants.ts`'s
 * `aChildWalksUpTheLibraryStepsAndIn` walks it on every seed in the pool.
 *
 * Coverage notes go to stderr, so a passing run says what it measured.
 */
import './headless-canvas.mjs';
import { Box3, BoxGeometry, BufferGeometry, Color, DataUtils, DoubleSide, FrontSide, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, PointLight, Quaternion, MeshBasicMaterial, MeshToonMaterial, Raycaster, Sphere, SphereGeometry, Sprite, Triangle, Vector2, Vector3, type BufferAttribute, type Light, type Material, type Object3D, type Side, type SpriteMaterial, type Texture } from 'three';
import { isOutlineMesh } from '../src/art/style/materials.ts';
import { groundNear } from '../src/world/building/ground.ts';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { JUMP_APEX_HEIGHT, PLAYER_PUT_DOWN, Player } from '../src/entities/Player.ts';
import { shelfLightPicture } from '../src/world/library/shelfLamps.ts';
import { LIBRARY_DEN_PLAN, LIBRARY_DEN_LANTERN_NODES, LIBRARY_DEN_ROOM_NODES, libraryDenPart } from '../src/art/models/libraryDenKit.ts';
import type { WornHat } from '../src/entities/WornHat.ts';
import { defaultCharacterChoice } from '../src/ui/CharacterCreation.ts';
import { InputSystem } from '../src/core/input/InputSystem.ts';
import { saveFlags } from '../src/state/flags.ts';
import { Physics, Solid, type Collider, type Mover } from '../src/physics/Physics.ts';
import { groundUnder } from '../src/world/building/ground.ts';
import { frames } from './lib/lateModels.mts';
import { FEET_LIFT, roomFor, standsAt, Walker } from './lib/bodyProbe.mts';
import { FOOT_HALF_WIDTH } from '../src/world/measuredTop.ts';
import { PEOPLE_GROUPS, SKIN } from '../src/physics/Physics.ts';
import { ceilingName, ceilingUnderside } from '../src/world/ceilings.ts';
import type { CharacterBody } from '../src/physics/CharacterBody.ts';
import { DRAGON_BELLY_REST_GLOW } from '../src/art/models/libraryCreatures.ts';
import {
  DRAGON_FRIEND_SECRET,
  DRAGON_HEAD_TURN_LIMIT,
  DRAGON_LOOK_RADIUS,
  DRAGON_MEET_RADIUS,
  DRAGON_NEST_SOLID,
  DRAGON_PUFF_GLOW,
  DRAGON_PUFF_SECONDS,
  DRAGON_SOLID,
  DRAGON_ZONE_ID,
} from '../src/world/library/LibraryDen.ts';
import { CAT_PILE_SOLID, CAT_SOLID, CAT_ZONE_ID, PET_GUARD_SECONDS, PET_SECONDS } from '../src/world/library/LibraryCat.ts';
import { MAX_FRAME_DELTA, PLAYER_LONGEST_STEP, PLAYER_RADIUS, BUILDING_STEP_UP, PLAYER_DECELERATION, PLAYER_MAX_SPEED, NPC_RADIUS } from '../src/core/constants.ts';
import { PALETTE } from '../src/core/palette.ts';
import { glowTexture } from '../src/core/textures.ts';
import { KID_REACH_HEIGHT } from '../src/art/models/kid.ts';
import { BLINK_DURATION } from '../src/art/style/faceLife.ts';
import { gameStore, type CuteThing } from '../src/state/index.ts';
import { BOOKS, CHAPTER_BOOKS, PICTURE_BOOKS, bookCollectionId, storyTimeMayRead, type LibraryBook } from '../src/world/library/books.ts';
import { isBookRead, markBookRead } from '../src/world/library/readBooks.ts';
import { RECOMMENDATION_ORDER, recommendFor } from '../src/world/library/recommendation.ts';
import { BookGlance, GLANCE_MOVE_CANCEL, type GlanceShot } from '../src/world/library/bookGlance.ts';
import { LIBRARY_SHOT_ROOM, StoryCamera, storySeats, type StoryStage } from '../src/world/library/storyCamera.ts';
import { cameraBreath, STILL_BREATH } from '../src/core/cameraBreath.ts';
import { OwlLensFade } from '../src/world/library/owlLensFade.ts';
import { EXHIBIT_SHOT_EASE_CANCEL, EXHIBIT_SHOT_EASE_IN, EXHIBIT_SHOT_EASE_OUT, HER_SHARE_MAX, SHOT_FLOOR_GRAZE, eyeInHallSpace, herBodyBox, shotAngles } from '../src/world/reptileHouse/exhibitCamera.ts';
import { FALLBACK_UNIT_PX } from '../src/core/uiScale.ts';
import { LIBRARY_CARD, hasLibraryCard } from '../src/world/library/libraryCard.ts';
import {
  BREATH_DEPTH,
  HEAD_TURN_LIMIT,
  OWL_BUBBLE_OVER_HEAD,
  OWL_CRUISE_OVER_STACKS,
  OWL_FLIGHT_SECONDS,
  OWL_LOOK_RANGE,
  OWL_PERCH_BACK,
  OWL_WING_BEAT,
  OWL_ZONE_ID,
  OWL_HEADROOM,
  owlCruiseHeight,
  owlFlightPose,
  owlPerch,
  owlWingOpening,
  flightReach,
  perchShape,
  OWL_WINGS_OPEN_FROM,
  SHUSH_COOLDOWN_SECONDS,
  SHUSH_RUN_SECONDS,
  SHUSH_WING_X,
  type LibraryOwl,
} from '../src/world/library/LibraryOwl.ts';
import { bookFaces } from '../src/world/library/reader/pageFaces.ts';
import { spreadOfLine } from '../src/world/library/reader/owlBookPages.ts';
import { READER_BLOCK_THICKNESS, READER_PAGE_HEIGHT, READER_PAGE_WIDTH } from '../src/world/library/reader/readerAssets.ts';
import type { OwlBook } from '../src/world/library/reader/owlBook.ts';
import { GATHER_TIMEOUT, STORY_EVERY, STORY_FIRST_AFTER, STORY_LISTENER_SECRET_ID, STORY_SIT_SECONDS, StoryTime, type StoryPhase } from '../src/world/library/storyTime.ts';
import { Parade } from '../src/entities/parade/Parade.ts';
import { STEP_ASIDE } from '../src/entities/parade/ParadeMember.ts';
import { shopItem } from '../src/world/building/shops/catalogue.ts';
import { playerNavGrid } from '../src/world/playerLattice.ts';
import { playBoundsAt } from '../src/world/spaceBounds.ts';
import { NAV_GRID_BUILDS, NavGrid } from '../src/world/NavGrid.ts';
import { GARDEN_PLAY_BOUNDARY } from '../src/world/boundary.ts';
import { visibleBounds, visiblePoints, visibleReachXZ } from '../src/art/style/measure.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { upFor } from '../src/world/up.ts';
import { PLAYER_SEPARATION, SEPARATION } from '../src/entities/npc/NpcSystem.ts';
import { GUEST_PACE } from '../src/entities/npc/residentLooks.ts';
import { KID_LEG_TIMEOUT, KID_ROUTE_ARRIVE, KID_SUMMON_PACE, libraryKidSeatArrive } from '../src/world/library/libraryKidDriver.ts';
import { LIBRARY_KID_SEED, LIBRARY_KID_SEED_STRIDE } from '../src/world/library/LibraryKids.ts';
import { bandCrossed } from '../src/world/tapSpacing.ts';
import { SPACE_GARDEN, SPACE_LIBRARY, spaceAt } from '../src/world/spaces.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { END_HALF, LibraryProps, libraryKeepOuts, segmentDistance, type BoxFootprint, type LibraryFootprint, type LibrarySolid } from '../src/world/library/props.ts';
import { bookcaseCentre, shelfBookSolid } from '../src/world/library/furnish.ts';
import { BOOK_REST_GLOW, COVER_SHEET_STAMP, readBookGrey } from '../src/art/models/displayBook.ts';
import { SHELF_LAMP_LENGTH, SHELF_LAMP_OUT, SHELF_LAMP_TOP } from '../src/art/models/shelfLampPlan.ts';
import { DISPLAY_BOOK_HEIGHT, DISPLAY_BOOK_WIDTH, DISPLAY_STAND_BOARD } from '../src/art/models/displayBookPlan.ts';
import { coverStamp } from './lib/coverStamp.mts';
import { SHELF_BOOK_ZONE_PREFIX, SHELF_BOOKS, shelfBookZoneId } from '../src/world/library/shelfBooks.ts';
import { Selection } from '../src/world/Selection.ts';
import { InteractRouter } from '../src/world/InteractRouter.ts';
import { libraryDenGap, LIBRARY_SECRET_BOOK_ZONE } from '../src/world/library/shell.ts';
import { buildLibraryDenShell, buildReadingRoomShell } from '../src/world/library/roomShell.ts';
import { SECRET_LEAF_OPEN, SLIDE, SLIDE_SECONDS, SWING_END, SWING_SECONDS, TWINKLE_PERIOD } from '../src/world/library/secretShelf.ts';
import { ART } from '../src/art/style/artPalette.ts';
import { floorIrradiance, LIBRARY_LIGHT_BUDGET } from '../src/world/library/lighting.ts';
import { libraryBookcaseSize, libraryCushionSize } from '../src/art/models/libraryAssets.ts';
import { libraryArmchairSize, libraryDeskSize } from '../src/art/models/libraryRoomAssets.ts';
import {
  createLibraryBookPile,
  createLibraryCat,
  createLibraryDragon,
  createLibraryDragonNest,
  createLibraryOwl,
} from '../src/art/models/libraryCreatures.ts';
import {
  catFaceTextures,
  dragonFaceTextures,
  LIBRARY_FACE_ROWS,
  LIBRARY_FACED_HEADS,
  libraryFaceCanvasSize,
  owlFaceTextures,
  type LibraryFacedHead,
} from '../src/art/models/libraryFaces.ts';
import {
  bookcaseFrontOut,
  libraryDenContains,
  libraryOlderContains,
  LIBRARY_OLDER_DOOR_HALF,
  LIBRARY_OLDER_DOOR_Z,
  LIBRARY_OLDER_INNER,
  LIBRARY_AISLES,
  LIBRARY_ARRIVAL,
  LIBRARY_BOOKCASES,
  LIBRARY_CAT_PILE,
  LIBRARY_CAT_STAND,
  LIBRARY_DEN_DOOR_HALF,
  LIBRARY_DEN_DOORWAY_STAND,
  LIBRARY_DEN_INNER,
  LIBRARY_DESK_STAND,
  LIBRARY_DOOR_HALF,
  LIBRARY_DOOR_X,
  LIBRARY_DRAGON_NEST,
  LIBRARY_DRAGON_STAND,
  LIBRARY_FLOOR_Y,
  LIBRARY_FURNITURE,
  LIBRARY_STANDING_LAMPS,
  LIBRARY_HALF_X,
  LIBRARY_HALF_Z,
  LIBRARY_INNER_X,
  LIBRARY_INNER_Z,
  LIBRARY_KID_PLANS,
  LIBRARY_LIBRARIAN_SPOT,
  LIBRARY_ORIGIN_X,
  LIBRARY_ORIGIN_Z,
  LIBRARY_PLAYER_SEATS,
  LIBRARY_READABLE_SLOTS,
  LIBRARY_SECRET_BOOK,
  LIBRARY_SECRET_BOOKCASE,
  LIBRARY_STORY_CHAIR,
  LIBRARY_SECRET_STAND,
  LIBRARY_WALL_HALF,
  libraryCushion,
  libraryFacingStoryChair,
  aisleNode,
  libraryKidAisle,
  libraryKidCircuit,
  libraryKidRugRoute,
  type FurnitureSpec,
  type LibraryKidPlan,
  type LocalPoint,
} from '../src/world/library/layout.ts';
import type { FrameContext } from '../src/core/types.ts';
import { LIBRARY_CHIPS, LIBRARY_LINES } from '../src/world/library/libraryLines.ts';
import { PRIMARY_ACTION, reachDistance, standRadiusOf, type InteractZone, type ZoneAction } from '../src/world/interact.ts';
import { ARRIVE_RADIUS } from '../src/entities/TapNavigator.ts';
import { FLOOR_TOLERANCE, SEAT_TOLERANCE, seatedErrors } from './lib/seatedPose.mts';

const OX = LIBRARY_ORIGIN_X;
const OZ = LIBRARY_ORIGIN_Z;
const CELL = 0.25;
/**
 * The resolver's slack: how far a body may end past a face it was pushed back
 * to, from a sub-step's overshoot. 3 cm, the room's and the facade's both.
 */
const RESOLVER_SLACK = 0.03;
/**
 * **How far over a top a flier's feet must be to pass over it**: her round
 * bottom clears a flat top by a hair, so 0.2 m is plenty, and it is the old
 * engine's jump grace (0.15) and 5 cm, the figure these controls always used.
 */
const OVER_A_TOP = 0.2;
/**
 * **Her feet this near a stone's top are on it**, not sunk into it: 0.15 m,
 * the old engine's jump grace kept as the figure — the building leans, so the
 * top asked at her middle can stand a few centimetres off the one under her.
 */
const ON_A_TOP = 0.15;
/** A capsule's square-off at a corner leaves `END_HALF · (√2 − 1)` of the drawn corner outside it. */
const CORNER_ALLOWANCE = END_HALF * (Math.SQRT2 - 1) + RESOLVER_SLACK;
/** Feet on the stone means on its top, to float noise: the sampler returns the plate's own height. */
const FEET_TOLERANCE = 1e-3;
/**
 * The same, for **her** feet on something: her body rests a skin over what
 * holds it (`Physics.SKIN`, where a character controller leaves it, #891).
 */
const HER_FEET_TOLERANCE = SKIN + FEET_TOLERANCE;

let bad = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) bad += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};
const note = (line: string): void => {
  process.stderr.write(`  note: ${line}\n`);
};

/**
 * **`LIBRARY_CHECK_MUTATE` — the one allow-list of this check's own
 * mutations** (#714 parts 4 and 5 arm theirs here; no clause invents a second
 * switch). Each breaks the thing one clause measures, in the check only —
 * never a test branch in game code — so the run must go red.
 *
 * Two guards, so a red proof cannot pass by accident: an unknown value throws
 * before anything is built, and a known value that **no clause in this build
 * arms** fails the verdict ("asserts nothing"), which is what a run would
 * otherwise quietly report on a branch where that clause has not landed yet.
 * A clause arms its mutation by asking {@link mutating}.
 *
 * `block-walk` is the real child's own (the WITH A REAL CHILD harness clause,
 * added with the harness); `wide-creature-tops` is CREATURES' (#719, plan
 * Step 13 on the engine: the dragon's and the cat's measured narrow tops made
 * whole, so the real child's jumps must land her on them — the control that
 * the jump sweep can see a child standing on a creature at all);
 * `undrawn-den-wall` is THE DEN, DRAWN's (#719, the den from the Artist's
 * kit: the drawn north wall taken out of the den, its body left, so the clause
 * that holds every drawn wall to its body must see one missing); `owl-not-solid`
 * is NEVER INSIDE HER's (#891: the owl's body out of the world, so the hops at
 * her chair must go into her); the rest are the plan's (Steps 3-14).
 */
const MUTATIONS = [
  '',
  'faces-upside-down',
  'shift-books',
  'read-stays-bright',
  'card-twice',
  'block-route',
  'block-cushion',
  'no-story',
  'no-lintel',
  'seal-den',
  'seal-older',
  'east-wall-stays',
  'lamps-out',
  'open-leaf-hollow',
  'resident-in-den',
  'block-walk',
  'fixed-hysteresis',
  'no-hysteresis',
  'tap-loses',
  'no-glance',
  'glance-stays',
  'wide-creature-tops',
  'undrawn-den-wall',
  'no-story-camera',
  'story-camera-stays',
  'story-camera-low',
  'story-camera-waits',
  'story-breath-off',
  'story-breath-wild',
  'story-stage-as-it-was',
  'owl-no-fade',
  'owl-book-late',
  'nav-whole-rebuilds',
  'nav-short-patch',
  'chair-mesh-slips',
  'no-step-aside',
  'shove-her',
  'owl-not-solid',
] as const;
type Mutation = Exclude<(typeof MUTATIONS)[number], ''>;
const MUTATE = process.env['LIBRARY_CHECK_MUTATE'] ?? '';
if (!(MUTATIONS as readonly string[]).includes(MUTATE)) {
  throw new Error(`LIBRARY_CHECK_MUTATE=${MUTATE} is not one of this check's mutations: ${MUTATIONS.filter((m) => m !== '').join(', ')}`);
}
let mutationArmed = false;
/** Is `name` the mutation this run was asked for? Asking is what arms it — see {@link MUTATIONS}. */
function mutating(name: Mutation): boolean {
  if (MUTATE !== name) return false;
  mutationArmed = true;
  return true;
}

/** Least-squares slope of one series against another (`check-reptile-house.mts`'s, for the painted faces). */
function slope(xs: readonly number[], ys: readonly number[]): number {
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i += 1) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  return den > 0 ? num / den : Number.NaN;
}

// ---------------------------------------------------------------------------
// The instrument: a flood fill over the plate at the player's radius.
// ---------------------------------------------------------------------------

interface Fill {
  readonly reached: Set<string>;
  readonly clear: Set<string>;
}

const key = (cx: number, cz: number): string => `${cx},${cz}`;
const cellOf = (x: number, z: number): [number, number] => [Math.round((x - OX) / CELL), Math.round((z - OZ) / CELL)];

/** On the walkable plate: the floor inside the walls, the older readers' room open off it (`libraryOlderContains`), plus the doorway's threshold. */
function onPlate(localX: number, localZ: number): boolean {
  if (Math.abs(localX) <= LIBRARY_INNER_X && Math.abs(localZ) <= LIBRARY_INNER_Z) return true;
  if (libraryOlderContains(localX, localZ)) return true;
  return Math.abs(localX - LIBRARY_DOOR_X) <= LIBRARY_DOOR_HALF && localZ > LIBRARY_INNER_Z && localZ <= LIBRARY_HALF_Z + 0.55;
}

/**
 * **The fill's floor: the plate, and the secret den** (#719) — asked of
 * `libraryDenContains`, the one owner of where the den is, never a rectangle
 * of this check's own. The den is in the domain whether its doorway is open or
 * shut, so a den spot the fill does not reach is one it looked for and could
 * not get to; CONTROL 1 proves it does get there when the doorway is empty.
 */
function onFloor(localX: number, localZ: number): boolean {
  return onPlate(localX, localZ) || libraryDenContains(localX, localZ);
}

/** A fill cell's room-local centre. */
function cellCentre(k: string): LocalPoint {
  const [cx, cz] = k.split(',').map(Number) as [number, number];
  return { x: cx * CELL, z: cz * CELL };
}

/**
 * `people`: whether the owl counts as in the way. She is one of the people
 * (her capsule is in their group), and the fill steps round the furniture and
 * walls, never round whoever happens to be standing about — but the clause
 * about her solid asks about her ({@link owlTouches}).
 */
function fill(physics: Physics, fromX: number, fromZ: number, radius = PLAYER_RADIUS, people = false): Fill {
  const clear = new Set<string>();
  // West as far as the den's west wall and a metre past it, east as far as the older readers' room's; the rest the plate's own reach.
  const fromCX = Math.floor((LIBRARY_DEN_INNER.west - 1) / CELL);
  const toCX = Math.ceil((LIBRARY_OLDER_INNER.east + 1) / CELL);
  const reachZ = Math.ceil((LIBRARY_HALF_Z + 1) / CELL);
  for (let cx = fromCX; cx <= toCX; cx += 1) {
    for (let cz = -reachZ; cz <= reachZ; cz += 1) {
      const x = OX + cx * CELL;
      const z = OZ + cz * CELL;
      if (!onFloor(x - OX, z - OZ)) continue;
      // Somewhere she can stand: her body put down within a step of the
      // floor — on it, or up on what she steps onto from it (a cushion, a
      // chair's seat) — and clear of every solid there (#891:
      // `Physics.standingSpot`, how the game puts a body down).
      if (standsWithinAStep(physics, x, z, radius) && !(people && owlTouches(x, z, radius))) clear.add(key(cx, cz));
    }
  }
  const [sx, sz] = cellOf(fromX, fromZ);
  const reached = new Set<string>();
  const queue: [number, number][] = [[sx, sz]];
  if (clear.has(key(sx, sz))) reached.add(key(sx, sz));
  while (queue.length > 0) {
    const [cx, cz] = queue.pop()!;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const k = key(cx + dx, cz + dz);
      if (reached.has(k) || !clear.has(k)) continue;
      reached.add(k);
      queue.push([cx + dx, cz + dz]);
    }
  }
  return { reached, clear };
}

/** Reached at the cell nearest (x, z), or a neighbour of it — a spot sits between cell centres. */
function reachedAt(result: Fill, x: number, z: number): boolean {
  const [cx, cz] = cellOf(x, z);
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) if (result.reached.has(key(cx + dx, cz + dz))) return true;
  }
  return false;
}

/**
 * **Her own body, walked** (#891): one `CharacterBody` her size per physics
 * world (`bodyProbe.mts`'s `Walker`), reused march after march and put away
 * ({@link putMarcherAway}) before anything else measures that world, so it is
 * never in a later question's way.
 */
let walker: { readonly world: Physics; readonly body: Walker } | null = null;
function marcher(physics: Physics): Walker {
  if (walker?.world !== physics) {
    putMarcherAway();
    walker = { world: physics, body: new Walker(physics, 'check:library') };
  }
  return walker.body;
}
/** Takes the marching body out of its world. */
function putMarcherAway(): void {
  walker?.body.dispose();
  walker = null;
}

/**
 * **The frame a stride is taken over**: her walking speed's (`PLAYER_MAX_SPEED`),
 * so a 5 cm stride is a walk, not a creep — no longer than the longest frame,
 * so the sprint stride is a sprint over it. A body stepping up does so from
 * its speed: at a creep (5 cm a 1/12 s frame, 0.6 m/s) hers stalls at an
 * 18 cm step for seconds, at a walk it climbs at once.
 */
function strideFrame(step: number): number {
  return Math.min(MAX_FRAME_DELTA, step / PLAYER_MAX_SPEED);
}

/**
 * March her body from `from` (its feet's height the floor she starts on)
 * towards `to` in `step`s a frame ({@link strideFrame}), the world stepped
 * after each; returns where her feet ended. `each` sees her feet after every frame.
 */
function march(physics: Physics, from: Vector3, to: Vector3, step: number, travel = 12, each?: (feet: Vector3) => void): Vector3 {
  return marcher(physics).march(from, to, step, travel, each ? { each, dt: strideFrame(step) } : { dt: strideFrame(step) });
}

/**
 * **A flier**: her body held at `from`'s height (gravity off — a jet pack at
 * a hover), moved along `(dx, dz)` in `step`s a frame, the world stepped
 * after each; returns where her feet ended. Feet at the floor walk instead.
 */
function fly(physics: Physics, from: Vector3, dx: number, dz: number, step: number, travel = 12, each?: (feet: Vector3) => void): Vector3 {
  const body = marcher(physics);
  const length = Math.hypot(dx, dz) || 1;
  if (from.y - LIBRARY_FLOOR_Y < FEET_LIFT) return march(physics, from, new Vector3(from.x + dx, from.y, from.z + dz), step, travel, each);
  body.body.place(from.x, from.y, from.z);
  for (let asked = 0; asked < travel; asked += step) {
    body.step((dx / length) * step, (dz / length) * step, strideFrame(step), { gravity: 0 });
    each?.(body.feet);
  }
  return body.feet.clone();
}

/**
 * **Can her body leave this spot?** — the question a pocket asks. A clear cell
 * the walking fill never reaches is a place her body fits and cannot walk to
 * (a chair's seat between its arms, a gap between three pieces): **a trap only
 * if she cannot get out of it**, and CLAUDE.md's rule is that "a pocket she can
 * get into but not out of is still a failure" — so this asks her own body, the
 * way `check:exits` asks it of every put-down: from `(x, z)` eight ways, a walk
 * and then a jump every time she lands, {@link LEAVE_SECONDS} each; she must
 * get {@link LEAVE_REACH} m across the floor. `'walking'`, `'jumping'` (it took
 * her jumps), or `null` — trapped.
 */
const LEAVE_REACH = 1.5;
const LEAVE_SECONDS = 2.5;
function leavesBy(physics: Physics, x: number, z: number): 'walking' | 'jumping' | null {
  const start = physics.standingSpot({ radius: PLAYER_RADIUS, height: Math.max(KID_HEIGHT, 2 * PLAYER_RADIUS) }, x, LIBRARY_FLOOR_Y, z, 0, { people: false });
  if (!start) return null;
  const dt = 1 / 30;
  const body = marcher(physics);
  for (const jump of [false, true]) {
    for (let k = 0; k < 8; k += 1) {
      const heading = (k * Math.PI) / 4;
      const to = { x: start.x + Math.sin(heading) * 10, z: start.z + Math.cos(heading) * 10 };
      const end = body.march(start, to, PLAYER_MAX_SPEED * dt, PLAYER_MAX_SPEED * LEAVE_SECONDS, { dt, jump });
      if (Math.hypot(end.x - start.x, end.z - start.z) >= LEAVE_REACH) return jump ? 'jumping' : 'walking';
    }
  }
  return null;
}

/**
 * **Is there anything solid at a point?** — a ball `radius` round centred at
 * `(x, y, z)` (a column no squatter than it is wide), clear of every solid or
 * not. People are not in the way.
 */
function bareAt(physics: Physics, x: number, y: number, z: number, radius: number): boolean {
  return physics.standsClear({ radius, height: 2 * radius }, x, y - radius, z, { people: false });
}

/**
 * **Her body could be put down here** — on the floor, or on whatever she
 * steps up onto from it (its top within `BUILDING_STEP_UP`), and clear of
 * every solid where it lands: `Physics.standingSpot` at the spot itself, the
 * game's own way of putting a body down. People are not in the way.
 */
function standsWithinAStep(physics: Physics, x: number, z: number, radius = PLAYER_RADIUS): boolean {
  return physics.standingSpot({ radius, height: Math.max(KID_HEIGHT, 2 * radius) }, x, LIBRARY_FLOOR_Y, z, 0, { people: false }) !== null;
}

/**
 * **She stands on the room's floor here** — her body, stood on the floor,
 * clear of every solid (`roomFor`): where a march may start, as the old
 * engine's `isClearCircle` start filter asked.
 */
function startsOnFloor(physics: Physics, x: number, z: number): boolean {
  return roomFor(physics, x, z, LIBRARY_FLOOR_Y);
}

/** A drawn box, room-local. */
interface DrawnBox extends BoxFootprint {
  readonly what: string;
  /** Its drawn top above the room's floor — where her feet come to rest on it. */
  readonly top: number;
  /** Its whole drawn height, arms and back included, where that is more than where she rests on it (a chair). */
  readonly overall?: number;
}

/** How far outside a drawn box (x, z) stands — negative inside. */
function outsideBox(box: BoxFootprint, x: number, z: number): number {
  const yaw = (box.facing * Math.PI) / 180;
  const dx = x - box.x;
  const dz = z - box.z;
  const along = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) - box.halfLength;
  const out = Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) - box.halfDepth;
  const outside = Math.hypot(Math.max(along, 0), Math.max(out, 0));
  return outside > 0 ? outside : Math.max(along, out);
}

/** A model's own-frame point carried to a piece's spot and turned with it (`furnish.ts`'s frame). */
function turned(piece: FurnitureSpec, x: number, z: number): LocalPoint {
  const yaw = (piece.facing * Math.PI) / 180;
  return { x: piece.at.x + x * Math.cos(yaw) + z * Math.sin(yaw), z: piece.at.z - x * Math.sin(yaw) + z * Math.cos(yaw) };
}

/**
 * **Her body's penetration of a drawn mesh, measured on the mesh** — for the
 * pieces whose drawn plan is not their box. A rolled armchair's arms end in
 * rounded fronts and the box the check draws round it is the model's plan,
 * corners and gaps between the rolls included: a capsule walked at its front
 * stops on the two rolls 0.106-0.115 m inside that box (9 Dec 2026, seed 5, all
 * four chairs), against the 0.071 the capsule's own square-off leaves at a
 * *box's* corner. So for these, "inside the drawing" is asked of the drawing:
 * the chair's baked body mesh in the scene (`library.<id>.body`), its triangles
 * in the world, and her capsule's axis (a vertical segment, a radius up from
 * her feet to a radius under her crown) against them. The depth is her radius
 * less the axis's distance to the nearest triangle: negative when she is clear,
 * a skin or so when she rests on it, positive when she is in it.
 */
const MESH_ALLOWANCE = 2 * SKIN;
const meshTriangles = new Map<string, Triangle[]>();
function drawnTriangles(name: string, slip: number): Triangle[] | null {
  const cached = meshTriangles.get(`${name}:${slip}`);
  if (cached) return cached;
  const mesh = scene.getObjectByName(`library.${name}.body`) as Mesh | undefined;
  const position = mesh?.geometry?.getAttribute('position') as BufferAttribute | undefined;
  if (!mesh || !position) return null;
  mesh.updateWorldMatrix(true, false);
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : position.count;
  const vertex = (i: number): Vector3 => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld).add(new Vector3(slip, 0, 0));
  const triangles: Triangle[] = [];
  for (let i = 0; i + 2 < count; i += 3) triangles.push(new Triangle(vertex(i), vertex(i + 1), vertex(i + 2)));
  meshTriangles.set(`${name}:${slip}`, triangles);
  return triangles;
}
const _onAxis = new Vector3();
const _onTriangle = new Vector3();
const _axisUp = new Vector3();
/**
 * Her radius less how near the drawn `triangles` come to her capsule's axis at `feet`: how far into the drawing she is.
 * **The axis runs along up** (`upFor`: the sphere's out in the park, +Y in a building): her body stands along it, and
 * on the lawn by the library that leans 15 degrees — a vertical axis put her 0.4 m "inside" the east side of a
 * building she rests a skin off.
 */
function capsuleDepth(triangles: readonly Triangle[], feet: Vector3): number {
  upFor(feet.x, feet.y, feet.z, _axisUp);
  const reach = PLAYER_RADIUS + 0.3;
  let nearest = Infinity;
  const lowT = PLAYER_RADIUS;
  const highT = KID_HEIGHT - PLAYER_RADIUS;
  for (const triangle of triangles) {
    const { a, b, c } = triangle;
    if (feet.x < Math.min(a.x, b.x, c.x) - reach - 2 || feet.x > Math.max(a.x, b.x, c.x) + reach + 2) continue;
    if (feet.z < Math.min(a.z, b.z, c.z) - reach - 2 || feet.z > Math.max(a.z, b.z, c.z) + reach + 2) continue;
    // The distance from a point sliding up the axis to a triangle is convex in the point's height: a ternary search finds its least.
    const distanceAt = (t: number): number => triangle.closestPointToPoint(_onAxis.copy(feet).addScaledVector(_axisUp, t), _onTriangle).distanceTo(_onAxis);
    let lo = lowT;
    let hi = highT;
    for (let i = 0; i < 24; i += 1) {
      const m1 = lo + (hi - lo) / 3;
      const m2 = hi - (hi - lo) / 3;
      if (distanceAt(m1) < distanceAt(m2)) hi = m2;
      else lo = m1;
    }
    nearest = Math.min(nearest, distanceAt((lo + hi) / 2));
  }
  return PLAYER_RADIUS - nearest;
}

/**
 * **The drawn body meshes under `roots`, as world triangles** — outlines (`renderOrder < 0`) and hidden meshes
 * left out: what her capsule is measured against ({@link capsuleDepth}) wherever a plan box is not the drawing.
 */
function bodyTriangles(...roots: (Object3D | undefined)[]): Triangle[] {
  const out: Triangle[] = [];
  for (const root of roots) {
    if (!root) continue;
    root.updateWorldMatrix(true, true);
    root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || mesh.renderOrder < 0 || !mesh.visible) return;
      const position = mesh.geometry.getAttribute('position') as BufferAttribute;
      const index = mesh.geometry.getIndex();
      const count = index ? index.count : position.count;
      const vertex = (i: number): Vector3 => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      for (let i = 0; i + 2 < count; i += 3) out.push(new Triangle(vertex(i), vertex(i + 1), vertex(i + 2)));
    });
  }
  return out;
}
/** A building's triangles bucketed on a 2 m plan grid, so a march of thousands of frames asks only what is near her. */
class TriangleGrid {
  private readonly cells = new Map<string, Triangle[]>();
  constructor(triangles: readonly Triangle[]) {
    for (const triangle of triangles) {
      const { a, b, c } = triangle;
      const x0 = Math.floor(Math.min(a.x, b.x, c.x) / 2);
      const x1 = Math.floor(Math.max(a.x, b.x, c.x) / 2);
      const z0 = Math.floor(Math.min(a.z, b.z, c.z) / 2);
      const z1 = Math.floor(Math.max(a.z, b.z, c.z) / 2);
      for (let x = x0; x <= x1; x += 1) {
        for (let z = z0; z <= z1; z += 1) {
          const key = `${x},${z}`;
          const bucket = this.cells.get(key);
          if (bucket) bucket.push(triangle);
          else this.cells.set(key, [triangle]);
        }
      }
    }
  }
  /** Her depth into these triangles at `feet`, from the buckets round her. */
  depthAt(feet: Vector3): number {
    const near: Triangle[] = [];
    const cx = Math.floor(feet.x / 2);
    const cz = Math.floor(feet.z / 2);
    for (let x = cx - 1; x <= cx + 1; x += 1) for (let z = cz - 1; z <= cz + 1; z += 1) near.push(...(this.cells.get(`${x},${z}`) ?? []));
    return near.length === 0 ? -Infinity : capsuleDepth(near, feet);
  }
}

/**
 * Every drawn box the room stands, **from the models** — each bookcase's
 * measured size at its spot, the desk's and every chair's measured footprint
 * at its drawn middle — never from the colliders, so a collider that has
 * slipped off its mesh cannot measure itself.
 */
function drawnBoxes(): DrawnBox[] {
  const boxes: DrawnBox[] = [];
  for (const spec of LIBRARY_BOOKCASES) {
    const size = libraryBookcaseSize(spec.kind);
    const centre = bookcaseCentre(spec);
    boxes.push({ what: `bookcase ${spec.id}`, x: centre.x, z: centre.z, facing: spec.facing, halfLength: size.length / 2, halfDepth: size.depth / 2, top: size.height });
  }
  const desk = libraryDeskSize();
  const chair = libraryArmchairSize();
  for (const piece of LIBRARY_FURNITURE) {
    if (piece.kind === 'desk') {
      const centre = turned(piece, desk.centreX, desk.centreZ);
      boxes.push({ what: 'the desk', x: centre.x, z: centre.z, facing: piece.facing, halfLength: desk.width / 2, halfDepth: desk.depth / 2, top: desk.top });
    } else if (piece.kind === 'armchair' || piece.kind === 'storyChair') {
      const centre = turned(piece, chair.centreX, chair.centreZ);
      boxes.push({ what: piece.id, x: centre.x, z: centre.z, facing: piece.facing, halfLength: chair.width / 2, halfDepth: chair.depth / 2, top: chair.seat, overall: chair.height });
    }
  }
  for (const solid of library.footprints) {
    if (!BOOKS.some((book) => solid.what === shelfBookSolid(book.id))) continue;
    const [a, b, c] = solid.points as [LocalPoint, LocalPoint, LocalPoint];
    const facing = LIBRARY_BOOKCASES.find((spec) => spec.id === LIBRARY_READABLE_SLOTS[BOOKS.findIndex((book) => solid.what === shelfBookSolid(book.id))]!.bookcase)!.facing;
    boxes.push({ what: solid.what, x: (a.x + c.x) / 2, z: (a.z + c.z) / 2, facing, halfLength: Math.hypot(b.x - a.x, b.z - a.z) / 2, halfDepth: Math.hypot(c.x - b.x, c.z - b.z) / 2, top: solid.top as number });
  }
  return boxes;
}

// ---------------------------------------------------------------------------
// 1. CONTROLS — the instrument, before the building.
// ---------------------------------------------------------------------------
console.log('CONTROL — the fill instrument:');
{
  // Both shells, the room's and the secret den's (#719), and no furniture —
  // so nothing in the den's doorway: no secret shelf to shut it — in a
  // physics world of their own, stood where the game stands them.
  const control = new Physics();
  const root = new Group();
  root.position.set(OX, LIBRARY_FLOOR_Y, OZ);
  const denRoot = new Group();
  root.add(denRoot);
  const shell = buildReadingRoomShell(root, control, frames());
  buildLibraryDenShell(denRoot, new LibraryProps(control), shell);
  root.updateMatrixWorld(true);
  control.flush();
  // A pen: four walls round an empty square — the sealed pocket this fill
  // exists to find.
  for (const [cx, cz, hx, hz] of [
    [0, -2.5, 2.8, 0.3],
    [0, 2.5, 2.8, 0.3],
    [-2.5, 0, 0.3, 2.8],
    [2.5, 0, 0.3, 2.8],
  ] as const) {
    control.addStatic(control.R.ColliderDesc.cuboid(hx, 2, hz).setTranslation(OX - 6 + cx, LIBRARY_FLOOR_Y + 2, OZ + cz), 'control pen');
  }
  // A collider made directly is in the world's questions from its next step.
  control.stepWorld();
  const seen = fill(control, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z);
  const pockets = [...seen.clear].filter((k) => !seen.reached.has(k));
  say(seen.reached.size > 10000, `the fill floods the empty room: ${seen.reached.size} cells reached`);
  say(pockets.length > 30 && !reachedAt(seen, OX - 6, OZ), `the fill sees a sealed pocket: ${pockets.length} clear cells inside a pen of four walls are unreachable`);
  say(!seen.clear.has(key(...cellOf(OX, OZ + LIBRARY_HALF_Z + 4))), 'nothing off the plate counts as floor');
  // And the body's own walk-out: sealed in four walls 2.0 m apart inside (the pen above is 4.4 m, room to walk the
  // {@link LEAVE_REACH} m the question asks within it) she cannot leave, and on open floor she can.
  for (const [cx, cz, hx, hz] of [
    [0, -1.15, 1.45, 0.15],
    [0, 1.15, 1.45, 0.15],
    [-1.15, 0, 0.15, 1.45],
    [1.15, 0, 0.15, 1.45],
  ] as const) {
    control.addStatic(control.R.ColliderDesc.cuboid(hx, 2, hz).setTranslation(OX + 6 + cx, LIBRARY_FLOOR_Y + 2, OZ + 6 + cz), 'control tight pen');
  }
  control.stepWorld();
  const penned = leavesBy(control, OX + 6, OZ + 6);
  const openFloor = leavesBy(control, OX + 3, OZ - 6);
  say(penned === null && openFloor === 'walking', `the walk-out says trapped in a pen 2.0 m across (${penned ?? 'trapped'}) and out on open floor (${openFloor ?? 'trapped'}) — the instrument that clears a pocket can say no`);
  // The den is in the fill's domain: with its doorway empty, the fill walks in.
  const denSpots = libraryKeepOuts().filter((spot) => spot.den);
  const denSpotsReached = denSpots.filter((spot) => reachedAt(seen, OX + spot.x, OZ + spot.z)).length;
  const denCells = [...seen.reached].filter((k) => libraryDenContains(cellCentre(k).x, cellCentre(k).z)).length;
  say(
    denSpots.length > 0 && denSpotsReached === denSpots.length && denCells > 50,
    `with nothing in the den's doorway the fill walks into the den: ${denSpotsReached} of ${denSpots.length} den spots and ${denCells} den cells reached ` +
      '— so the den is in its domain, and a den spot it does not reach later is one it looked for',
  );
}

// ---------------------------------------------------------------------------
// The real building, in the real park.
// ---------------------------------------------------------------------------
// Built the way a `/library` link builds it: with no cat bus at the kerb. A
// deep link boots with `arriveByBus: false` (`main.ts`), and a returning save
// has already arrived; headless, the arrival's default is the save's flag
// (`arrivalIsDue`), so it is set first. Without it, `world.attachPlayer` seats
// WITH A REAL CHILD's player in the bus, riding, and the Library (rightly)
// refuses to let a riding child through its door. Nothing before that section
// reads the arrival: the probe above is never attached to the world.
saveFlags.markArrived();
const { world, scene, camera } = quietly(() => buildHeadlessPark());
const library = world.library;
const physics = world.physics;
/**
 * **The reading room's ceiling** (`ceilings.ts`, Jim 10 Dec 2026): a ray looking for a top from above the room starts under it — a ray from
 * high over the room meets the ceiling first, and every top in the room reads as the ceiling's.
 */
const ROOM_CEILING_UNDERSIDE = (() => {
  let found = Number.NaN;
  physics.world.forEachCollider((collider) => {
    if (physics.infoOf(collider)?.what === ceilingName("the library's reading room")) found = ceilingUnderside(collider);
  });
  if (!Number.isFinite(found)) throw new Error("check:library: the reading room has no ceiling in the physics world (ceilings.ts's addCeiling)");
  return found;
})();
// Every solid the park made, built, so the first question asks the world as it stands.
physics.flush();
/**
 * **The ground outside at `(x, z)`** — the drawn step, the plinth or the
 * terrain, asked of the physics world (`building/ground.ts`) from three metres
 * over the terrain there: where a march out here starts.
 */
const onGround = (x: number, z: number): Vector3 => new Vector3(x, groundUnder(physics, x, z, terrainHeight(x, z) + 3), z);
const remove = process.env['LIBRARY_CHECK_REMOVE'];
/** The solids `LIBRARY_CHECK_REMOVE` took out: a clause that takes a solid out and puts it back leaves these out. */
const removedOnPurpose = new Set<LibrarySolid>();
/**
 * **Takes one of the reading room's solids out of the physics world** — a
 * still solid (`removeSolid`) or a moving one (`setMoverEnabled` off) — and steps the
 * world, since a removal is invisible to questions until it steps. Gone for
 * good: a clause that wants a moving solid out for a while disables it
 * instead (`Physics.setMoverEnabled`).
 */
const takeOut = (solid: LibrarySolid): void => {
  // A moving solid is switched off rather than removed, so its handle stays good to ask about.
  if (isMover(solid.solid)) physics.setMoverEnabled(solid.solid, false);
  else physics.removeSolid(solid.solid);
  physics.stepWorld();
};
/** A moving solid (the owl, the secret shelf's leaf), or a still one. */
function isMover(solid: Solid | Mover): solid is Mover {
  return !(solid instanceof Solid);
}
/**
 * **A block a mutation or a control puts down** (#891: invisible `addStatic`
 * cuboids, 4 m tall, on the room's floor): a wall from `(ax, az)` to
 * `(bx, bz)`, `half` thick either side, or a disc. In the world's questions
 * from the next step, which these take; {@link unblock} takes one away.
 */
const blockSegment = (ax: number, az: number, bx: number, bz: number, half: number, what: string): Collider => {
  const yaw = Math.atan2(bx - ax, bz - az);
  const length = Math.hypot(bx - ax, bz - az);
  const collider = physics.addStatic(
    physics.R.ColliderDesc.cuboid(half, 2, length / 2 + half)
      .setTranslation((ax + bx) / 2, LIBRARY_FLOOR_Y + 2, (az + bz) / 2)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }),
    what,
  );
  physics.stepWorld();
  return collider;
};
const blockDisc = (x: number, z: number, radius: number, what: string): Collider => {
  const collider = physics.addStatic(physics.R.ColliderDesc.cylinder(2, radius).setTranslation(x, LIBRARY_FLOOR_Y + 2, z), what);
  physics.stepWorld();
  return collider;
};
const unblock = (collider: Collider): void => {
  physics.remove(collider);
  physics.stepWorld();
};
/**
 * **The top over a room-local point, over the room's floor**: a ray straight
 * down from high over the room onto the first solid it meets — `0` where that
 * is the floor. People in the way only if asked (`people: true`: the owl, the
 * children, her body).
 */
const topOver = (x: number, z: number, asking: { readonly people?: boolean; readonly exclude?: Collider | null } = {}): number => {
  const hit = physics.groundBelow(OX + x, ROOM_CEILING_UNDERSIDE - SKIN, OZ + z, ROOM_CEILING_UNDERSIDE - LIBRARY_FLOOR_Y + 5, asking);
  return hit ? Math.max(0, hit.y - LIBRARY_FLOOR_Y) : 0;
};
/**
 * **The owl, asked about by herself** (#891): does her capsule — the one
 * collider of her moving solid — meet a column `radius` round stood on the
 * floor at `(x, z)`? She is one of the people, so a question that steps round
 * the crowd steps round her too; this asks of her alone.
 */
const owlTouches = (x: number, z: number, radius: number): boolean => {
  const capsule = library.owl.solid.colliders[0];
  if (!capsule) throw new Error("the owl's moving solid has no collider");
  if (!library.owl.solid.body.isEnabled()) return false;
  const height = Math.max(KID_HEIGHT, 2 * radius);
  return capsule.intersectsShape(new physics.R.Cylinder(height / 2, radius), { x, y: LIBRARY_FLOOR_Y + FEET_LIFT + height / 2, z }, { x: 0, y: 0, z: 0, w: 1 });
};
/** Room for a column `radius` round on the floor at `(x, z)` — clear of every solid **and of the owl** (the crowd and her body aside). */
const clearOfOwlToo = (x: number, z: number, radius = PLAYER_RADIUS): boolean => roomFor(physics, x, z, LIBRARY_FLOOR_Y, radius) && !owlTouches(x, z, radius);
/**
 * **The highest point of a solid as the physics world has it**, over the
 * room's floor: its collider's corners or vertices, turned and placed as the
 * collider is — a cuboid's eight corners, a hull's points, a capsule's crown.
 */
const solidTop = (collider: Collider | null | undefined): number => {
  if (!collider) return Number.NaN;
  const at = collider.translation();
  const turn = collider.rotation();
  const q = new Quaternion(turn.x, turn.y, turn.z, turn.w);
  const points: Vector3[] = [];
  const vertices = collider.vertices();
  if (vertices && vertices.length > 0) {
    for (let i = 0; i < vertices.length; i += 3) points.push(new Vector3(vertices[i]!, vertices[i + 1]!, vertices[i + 2]!));
  } else if (collider.shapeType() === physics.R.ShapeType.Cuboid) {
    const h = collider.halfExtents();
    if (h) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) points.push(new Vector3(sx * h.x, sy * h.y, sz * h.z));
  } else {
    // A capsule, a cylinder or a ball, stood up its own Y.
    const half = collider.shapeType() === physics.R.ShapeType.Ball ? 0 : collider.halfHeight();
    const cap = collider.shapeType() === physics.R.ShapeType.Cylinder ? 0 : collider.radius();
    points.push(new Vector3(0, half + cap, 0));
  }
  let top = -Infinity;
  for (const point of points) top = Math.max(top, point.applyQuaternion(q).y + at.y);
  return top - LIBRARY_FLOOR_Y;
};
if (remove) {
  const victims = library.solids.filter((solid) => solid.what.includes(remove));
  if (victims.length === 0) throw new Error(`LIBRARY_CHECK_REMOVE=${remove} names no solid`);
  for (const victim of victims) {
    takeOut(victim);
    removedOnPurpose.add(victim);
  }
  note(`REMOVED ${victims.map((v) => v.what).join(', ')} on purpose — this run must go red`);
}
if (process.env['LIBRARY_CHECK_OPEN_SHELL']) {
  // The drawn building is one solid now (#891): taking it out opens every wall at once.
  physics.removeSolid(library.exteriorSolid);
  physics.stepWorld();
  note(`REMOVED the drawn building's solid ('library') on purpose — FACADE and STEPS must go red`);
}
for (const gone of ['LIBRARY_CHECK_OPEN_CORNERS', 'LIBRARY_CHECK_OPEN_EDGE']) {
  if (process.env[gone]) {
    throw new Error(
      `${gone}: the cella's corner squares and the plinth's traced edges are gone (#891) — the drawn building is one solid; LIBRARY_CHECK_OPEN_SHELL=1 takes it out`,
    );
  }
}

console.log(`\nCONTROL on the real room — a disc on ${LIBRARY_DESK_STAND.what}:`);
{
  const blocker = physics.addStatic(
    physics.R.ColliderDesc.cylinder(2, 1.2).setTranslation(OX + LIBRARY_DESK_STAND.x, LIBRARY_FLOOR_Y + 2, OZ + LIBRARY_DESK_STAND.z),
    'check:library control disc',
  );
  physics.stepWorld();
  const blocked = fill(physics, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z);
  say(!reachedAt(blocked, OX + LIBRARY_DESK_STAND.x, OZ + LIBRARY_DESK_STAND.z), `with the disc down, the fill calls ${LIBRARY_DESK_STAND.what} unreachable (the instrument can say no)`);
  physics.remove(blocker);
  physics.stepWorld();
  const open = fill(physics, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z);
  say(reachedAt(open, OX + LIBRARY_DESK_STAND.x, OZ + LIBRARY_DESK_STAND.z), `taken back out, it is reachable again (and can say yes)`);
}

console.log(`\nREACHABILITY — ${library.solids.length} solids made from the reading room's and the den's drawings, the secret shelf shut:`);
{
  const seen = fill(physics, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z);
  say(seen.reached.size > 5000, `the fill leaves the arrival: ${seen.reached.size} cells reached of ${seen.clear.size} clear`);
  const keepOuts = libraryKeepOuts();
  const roomSpots = keepOuts.filter((spot) => !spot.den);
  const denSpots = keepOuts.filter((spot) => spot.den);
  let unreachable = 0;
  for (const spot of roomSpots) {
    if (!reachedAt(seen, OX + spot.x, OZ + spot.z)) {
      unreachable += 1;
      say(false, `${spot.what} at (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}) is not reachable from the arrival`);
    }
  }
  say(unreachable === 0, `every keep-out in the reading room is reachable: ${roomSpots.length - unreachable} of ${roomSpots.length}`);
  // The den's (#719): the shut secret shelf seals its doorway, so the fill —
  // whose domain holds the den, as CONTROL 1 showed — must not get there.
  const leaked = denSpots.filter((spot) => reachedAt(seen, OX + spot.x, OZ + spot.z));
  for (const spot of leaked) say(false, `${spot.what} at (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}) IS reachable with the secret shelf shut — the den's doorway is open`);
  say(denSpots.length > 0 && leaked.length === 0, `no keep-out in the secret den is reachable while the secret shelf is shut: ${denSpots.length - leaked.length} of ${denSpots.length} sealed off`);
  say(reachedAt(seen, OX + LIBRARY_DOOR_X, OZ + LIBRARY_HALF_Z), "the exit band's centre is reachable");
  // Every drawn box is solid. One taller than a step must not be reached at
  // all; one she steps up onto (a chair's seat) is reached — she stands on it —
  // so for that one the clause asks the floor-level question directly: a body
  // with her feet on the floor in its middle has no room there.
  let steppedOnto = 0;
  for (const box of drawnBoxes()) {
    if (box.halfDepth * 2 < 0.5) continue;
    if (box.top <= BUILDING_STEP_UP) {
      steppedOnto += 1;
      if (roomFor(physics, OX + box.x, OZ + box.z, LIBRARY_FLOOR_Y)) say(false, `${box.what}'s middle has room for a body standing on the floor — it is not solid`);
    } else if (reachedAt(seen, OX + box.x, OZ + box.z)) {
      say(false, `${box.what}'s middle IS reachable — it is not solid`);
    }
  }
  note(`${steppedOnto} drawn box(es) within one ${BUILDING_STEP_UP} m step of the floor (their middles are stood on, so asked as solid at the floor instead)`);
  // Drawn implies solid: every readable book (#718) stands where she cannot
  // walk — inside its case's solid, never a mesh in the open a child strolls through.
  let walkable = 0;
  for (const placed of library.shelfBooks) {
    if (!reachedAt(seen, OX + placed.local.x, OZ + placed.local.z)) continue;
    walkable += 1;
    say(false, `readable book '${placed.book.id}' on ${placed.slot.bookcase}, at (${placed.local.x.toFixed(2)}, ${placed.local.z.toFixed(2)}), IS reachable — drawn, and not solid`);
  }
  say(
    library.shelfBooks.length === BOOKS.length && walkable === 0,
    `every readable book stands inside solid shelving, out of her walk: ${library.shelfBooks.length - walkable} of ${library.shelfBooks.length} (${BOOKS.length} books)`,
  );
  // The unreached clear cells must be the den's — the one pocket the room is
  // meant to have, while the shelf is shut — and nobody else's.
  const pockets = [...seen.clear].filter((k) => !seen.reached.has(k));
  const strays = pockets.filter((k) => !libraryDenContains(cellCentre(k).x, cellCentre(k).z));
  // A clear cell the fill cannot walk to is a trap only if her body cannot leave it (9 Dec 2026: the one at
  // (15.00, -10.25) is the east armchair's seat, a place she can only get to by a jump, and leaves by walking).
  const trapped: string[] = [];
  const hopped: string[] = [];
  for (const k of strays) {
    const at = cellCentre(k);
    const how = leavesBy(physics, OX + at.x, OZ + at.z);
    if (how === null) trapped.push(k);
    else hopped.push(`(${at.x.toFixed(2)}, ${at.z.toFixed(2)}) leaves by ${how}`);
  }
  note(`${strays.length} clear cell(s) outside the secret den the walking fill cannot reach, ${hopped.length} of them cells her body leaves again${hopped.length ? ` — ${hopped.slice(0, 6).join('; ')}` : ''}`);
  if (trapped.length > 0) {
    const sample = trapped.slice(0, 6).map((k) => `(${cellCentre(k).x.toFixed(2)}, ${cellCentre(k).z.toFixed(2)})`);
    say(false, `${trapped.length} clear cell(s) outside the secret den cannot be walked to and her body cannot leave them, walking or jumping (${LEAVE_REACH} m in ${LEAVE_SECONDS} s, eight ways) — a pocket a child could be stuck in: ${sample.join(' ')}…`);
  }
  const inDen = pockets.length - strays.length;
  say(
    trapped.length === 0 && inDen > 50,
    `the one pocket is the secret den: ${pockets.length} clear cells are unreached, ${inDen} of them inside libraryDenContains (more than 50 wanted) and ${strays.length} anywhere else (${trapped.length} she cannot leave); ` +
      `the other ${seen.clear.size - pockets.length} clear cells are all reached`,
  );
  note(
    `${keepOuts.length} keep-outs: ${roomSpots.length} in the reading room (arrival, doorway, desk, rug, seats, secret shelf, ` +
      `${LIBRARY_READABLE_SLOTS.length} readable slots, every aisle node) and ${denSpots.length} in the secret den (${denSpots.map((spot) => spot.what).join(', ')})`,
  );
}

console.log('\nAISLES — a player disc swept along every aisle:');
{
  let stations = 0;
  let blocked = 0;
  for (const aisle of LIBRARY_AISLES) {
    for (let i = 0; i + 1 < aisle.points.length; i += 1) {
      const a = aisle.points[i]!;
      const b = aisle.points[i + 1]!;
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = 0; s <= length; s += CELL) {
        const t = length === 0 ? 0 : s / length;
        const x = OX + a.x + (b.x - a.x) * t;
        const z = OZ + a.z + (b.z - a.z) * t;
        stations += 1;
        // A step she walks onto is no block (a cushion beside the way): her body put down within a step of the floor.
        if (!standsWithinAStep(physics, x, z)) {
          blocked += 1;
          if (blocked <= 5) say(false, `aisle '${aisle.id}' is blocked at (${(x - OX).toFixed(2)}, ${(z - OZ).toFixed(2)})`);
        }
      }
    }
  }
  say(blocked === 0, `${stations} stations swept on ${LIBRARY_AISLES.length} aisles, ${blocked} blocked`);
}

console.log('\nMARCHED at every case, the desk and every chair — 16 bearings, 5 cm and the sprint stride:');
{
  // CONTROL — the mesh measure reads what it is given: a wall plane (x = 0.5, 1 m square) and her axis 0.10 m inside
  // her own radius of it, and 0.05 m outside it. Before any chair is measured with it.
  // In the library's own flat space (up is +Y there, as it is for the chairs); out in the park the capsule leans with the sphere.
  const at = (x: number, y: number, z: number): Vector3 => new Vector3(OX + x, y, OZ + z);
  const wall = [
    new Triangle(at(0.5, -0.5, -0.5), at(0.5, 0.5, -0.5), at(0.5, 0.5, 0.5)),
    new Triangle(at(0.5, -0.5, -0.5), at(0.5, 0.5, 0.5), at(0.5, -0.5, 0.5)),
  ];
  const inside = capsuleDepth(wall, at(0.5 + PLAYER_RADIUS - 0.1, -0.5, 0));
  const clear = capsuleDepth(wall, at(0.5 + PLAYER_RADIUS + 0.05, -0.5, 0));
  say(Math.abs(inside - 0.1) < 1e-3 && Math.abs(clear + 0.05) < 1e-3, `CONTROL: her capsule 0.10 m into a wall reads ${inside.toFixed(4)} m, 0.05 m clear of it ${clear.toFixed(4)} m — the mesh measure reads depth`);
  const boxes = drawnBoxes();
  let marches = 0;
  let skipped = 0;
  let worst = { what: '', over: -Infinity, depth: 0, allowance: 0 };
  let meshBoxes = 0;
  const climbs: { what: string; up: number; over: number }[] = [];
  let highest = 0;
  for (const box of boxes) {
    let deepest = -Infinity;
    // The rolled chairs are measured on their drawn meshes (`capsuleDepth`); `chair-mesh-slips` moves that
    // mesh 0.2 m aside while measuring — a collider that has slipped off its drawing — and must go red.
    const drawn = box.overall !== undefined ? drawnTriangles(box.what, mutating('chair-mesh-slips') ? 0.2 : 0) : null;
    const allowance = drawn ? MESH_ALLOWANCE : CORNER_ALLOWANCE;
    if (drawn) meshBoxes += 1;
    for (let b = 0; b < 16; b += 1) {
      const angle = (b / 16) * Math.PI * 2;
      const reach = Math.hypot(box.halfLength, box.halfDepth) + 2.2;
      const start = new Vector3(OX + box.x + Math.cos(angle) * reach, 0, OZ + box.z + Math.sin(angle) * reach);
      if (!onPlate(start.x - OX, start.z - OZ) || !startsOnFloor(physics, start.x, start.z)) {
        skipped += 1;
        continue;
      }
      for (const step of [0.05, PLAYER_LONGEST_STEP]) {
        marches += 1;
        const end = march(physics, start, new Vector3(OX + box.x, 0, OZ + box.z), step, reach + 1);
        // Up on something (a chair's seat she stepped onto): over the drawing,
        // not in it — her body is a solid's, and the solid is the drawing (#891).
        // How high is reported, and a top past a step is a climb she cannot make.
        const up = end.y - LIBRARY_FLOOR_Y; // flat-ok: her feet over the reading room's own flat floor, off the sphere
        if (up > FEET_LIFT) {
          climbs.push({ what: box.what, up, over: up - (box.overall ?? box.top) });
          highest = Math.max(highest, up);
          continue;
        }
        deepest = Math.max(deepest, drawn ? capsuleDepth(drawn, end) : PLAYER_RADIUS - outsideBox(box, end.x - OX, end.z - OZ));
      }
    }
    if (deepest - allowance > worst.over) worst = { what: box.what, over: deepest - allowance, depth: deepest, allowance };
    if (deepest > allowance) say(false, `${box.what}: a body's edge got ${deepest.toFixed(3)} m into ${drawn ? 'its drawn mesh' : 'it'} (allowance ${allowance.toFixed(3)})`);
  }
  say(worst.over <= 0, `${boxes.length} drawn boxes (${meshBoxes} measured on their drawn meshes), ${marches} marches; deepest a body's edge got into one past its allowance: ${worst.over.toFixed(3)} m (${worst.what || 'none'}${worst.what ? `, ${worst.depth.toFixed(3)} m in, allowance ${worst.allowance.toFixed(3)}` : ''}); boxes allow ${CORNER_ALLOWANCE.toFixed(3)}, meshes ${MESH_ALLOWANCE.toFixed(3)}`);
  note(`${skipped} march starts skipped (off the plate or inside another solid)`);
  // 8 Dec ruling: she may stand on anything she can get up onto, and her body
  // steps up what is within a step — a stack of drawn ledges (a bookcase's
  // plinth, then its lowest shelf; a chair's seat, then its arm) is a stair.
  // So a march that ends up on a piece is not a failure; one that ends up
  // OVER the piece's own drawn height is a body held up by nothing drawn.
  const floating = climbs.filter((climb) => climb.over > FEET_LIFT);
  say(
    floating.length === 0,
    `${climbs.length} march(es) ended up on a piece (the highest ${highest.toFixed(2)} m, by steps — ruling 8 Dec: she may stand on what she can get up onto), ` +
      `${floating.length} of them over the piece's own drawn height${floating.length ? `: ${floating.slice(0, 4).map((climb) => `${climb.what} ${climb.up.toFixed(2)} m, ${climb.over.toFixed(2)} over`).join(', ')}` : ''}; ` +
      `on: ${[...new Set(climbs.map((climb) => climb.what))].join(', ') || 'none'}`,
  );
  // The walls: from inside, at 12 stations a side, nobody leaves but through the door.
  let escaped = 0;
  let wallSkipped = 0;
  for (let i = 0; i < 12; i += 1) {
    const t = -0.9 + (1.8 * i) / 11;
    for (const [from, to] of [
      [new Vector3(OX + t * LIBRARY_INNER_X, 0, OZ - 6), new Vector3(OX + t * LIBRARY_INNER_X, 0, OZ - 30)],
      [new Vector3(OX + t * LIBRARY_INNER_X, 0, OZ + 9), new Vector3(OX + t * LIBRARY_INNER_X, 0, OZ + 30)],
      [new Vector3(OX - 12, 0, OZ + t * LIBRARY_INNER_Z), new Vector3(OX - 40, 0, OZ + t * LIBRARY_INNER_Z)],
      [new Vector3(OX + 12, 0, OZ + t * LIBRARY_INNER_Z), new Vector3(OX + 40, 0, OZ + t * LIBRARY_INNER_Z)],
    ] as const) {
      // From the floor, clear: a start inside a bookcase is no start at all.
      if (!startsOnFloor(physics, from.x, from.z)) {
        wallSkipped += 1;
        continue;
      }
      const end = march(physics, from, to, PLAYER_LONGEST_STEP, 30);
      const lx = end.x - OX;
      const lz = end.z - OZ;
      const throughDoor = Math.abs(lx - LIBRARY_DOOR_X) < LIBRARY_DOOR_HALF && lz > LIBRARY_INNER_Z;
      if ((Math.abs(lx) > LIBRARY_HALF_X + 0.05 || Math.abs(lz) > LIBRARY_HALF_Z + 0.05) && !throughDoor && !libraryOlderContains(lx, lz)) escaped += 1;
    }
  }
  say(escaped === 0 && wallSkipped < 24, `the walls hold: ${escaped} of ${48 - wallSkipped} marches left the room other than through the door (${wallSkipped} of 48 starts inside a solid, skipped)`);
}

console.log("\nOLDER READERS' ROOM — in through its doorway, and its walls marched at:");
{
  const inner = LIBRARY_OLDER_INNER;
  const middle = { x: (inner.west + inner.east) / 2, z: LIBRARY_OLDER_DOOR_Z };
  if (mutating('seal-older')) {
    blockSegment(OX + LIBRARY_HALF_X, OZ + LIBRARY_OLDER_DOOR_Z - LIBRARY_OLDER_DOOR_HALF, OX + LIBRARY_HALF_X, OZ + LIBRARY_OLDER_DOOR_Z + LIBRARY_OLDER_DOOR_HALF, LIBRARY_WALL_HALF, 'seal-older');
    note("WALLED the older readers' doorway up on purpose — this run must go red");
  }
  // The doorway, both ways, down its middle and a body's width inside each post, at both strides.
  let through = 0;
  let tries = 0;
  const side = LIBRARY_OLDER_DOOR_HALF - PLAYER_RADIUS - 0.35;
  for (const off of [-side, 0, side]) {
    for (const step of [0.05, PLAYER_LONGEST_STEP]) {
      for (const inwards of [true, false]) {
        tries += 1;
        const z = OZ + LIBRARY_OLDER_DOOR_Z + off;
        const reading = new Vector3(OX + 15.4, 0, z);
        const older = new Vector3(OX + 20.6, 0, z);
        const end = march(physics, inwards ? reading : older, inwards ? older : reading, step, 5.4);
        if (Math.abs(end.x - (inwards ? older : reading).x) < 0.5) through += 1;
      }
    }
  }
  say(through === tries, `${through} of ${tries} walks through the older readers' doorway (its middle and ${side.toFixed(2)} m either side, in and out, both strides) came out the other end`);

  // Its walls: sixteen bearings from its middle, both strides, none of them out but by the doorway.
  let escaped = 0;
  let marches = 0;
  for (let b = 0; b < 16; b += 1) {
    const angle = (b / 16) * Math.PI * 2;
    for (const step of [0.05, PLAYER_LONGEST_STEP]) {
      marches += 1;
      const from = new Vector3(OX + middle.x, 0, OZ + middle.z);
      const end = march(physics, from, new Vector3(from.x + Math.cos(angle) * 40, 0, from.z + Math.sin(angle) * 40), step, 30);
      if (!onPlate(end.x - OX, end.z - OZ)) escaped += 1;
    }
  }
  say(escaped === 0, `the older readers' room's walls hold: ${escaped} of ${marches} marches from its middle left the library's floor`);
}

/** Her body from `from` along (dx, dz) in `step`s: walked from the floor, or held at its height (a flier's, {@link fly}); returns where her feet ended. */
function marchAt(from: Vector3, dx: number, dz: number, step: number, travel = 12, each?: (feet: Vector3) => void): Vector3 {
  return fly(physics, from, dx, dz, step, travel, each);
}

console.log("\nDEN WALLS — bodies in the secret den, marched at its three walls, never leave it but by its doorway:");
{
  // Twelve bodies over the den's floor, a hand's breadth clear of every wall,
  // from the den's own inner faces (layout.ts) — never typed here.
  const inner = LIBRARY_DEN_INNER;
  const x0 = inner.west + PLAYER_RADIUS + 0.2;
  const x1 = -(LIBRARY_HALF_X + LIBRARY_WALL_HALF) - PLAYER_RADIUS - 0.2;
  const z0 = inner.north + PLAYER_RADIUS + 0.2;
  const z1 = inner.south - PLAYER_RADIUS - 0.2;
  const bodies: LocalPoint[] = [];
  for (let i = 0; i < 4; i += 1) for (let j = 0; j < 3; j += 1) bodies.push({ x: x0 + ((x1 - x0) * i) / 3, z: z0 + ((z1 - z0) * j) / 2 });
  /** Each heading, and how far a body's edge has got past that wall's drawn inner face (negative: short of it). */
  const headings = [
    { name: 'west (−X)', dx: -1, dz: 0, past: (p: LocalPoint): number => inner.west - (p.x - PLAYER_RADIUS) },
    { name: 'north (−Z)', dx: 0, dz: -1, past: (p: LocalPoint): number => inner.north - (p.z - PLAYER_RADIUS) },
    { name: 'south (+Z)', dx: 0, dz: 1, past: (p: LocalPoint): number => p.z + PLAYER_RADIUS - inner.south },
  ] as const;
  let placed = 0;
  let marches = 0;
  let escaped = 0;
  const deepest = headings.map(() => -Infinity);
  // The baby dragon on its nest (#719, plan Step 13) fills the den's far
  // corner: and its long book stands by it: a grid spot whose body would stand in one of those three solids is
  // set apart by name, never by a rectangle of this clause's own — and only
  // those; a body that cannot stand anywhere else still fails.
  const creatureSolids = library.footprints.filter((solid) => solid.what === DRAGON_SOLID || solid.what === DRAGON_NEST_SOLID || solid.what === "the dragon's long book");
  const underCreatures: string[] = [];
  for (const body of bodies) {
    if (libraryDenContains(body.x, body.z) && creatureSolids.some((solid) => depthInSolid(solid, body) > -PLAYER_RADIUS)) {
      underCreatures.push(`(${body.x.toFixed(2)}, ${body.z.toFixed(2)})`);
      continue;
    }
    if (!libraryDenContains(body.x, body.z) || !startsOnFloor(physics, OX + body.x, OZ + body.z)) {
      say(false, `a body could not be stood in the den at (${body.x.toFixed(2)}, ${body.z.toFixed(2)}) — nothing is measured from there`);
      continue;
    }
    placed += 1;
    for (const [h, heading] of headings.entries()) {
      for (const step of [0.05, PLAYER_LONGEST_STEP]) {
        marches += 1;
        const end = marchAt(new Vector3(OX + body.x, LIBRARY_FLOOR_Y, OZ + body.z), heading.dx, heading.dz, step);
        const at = { x: end.x - OX, z: end.z - OZ };
        deepest[h] = Math.max(deepest[h]!, heading.past(at));
        if (!libraryDenContains(at.x, at.z) && !onPlate(at.x, at.z)) {
          escaped += 1;
          if (escaped <= 4) {
            say(false, `a body marched ${heading.name} from (${body.x.toFixed(2)}, ${body.z.toFixed(2)}) at ${step.toFixed(2)} m a step ended at (${at.x.toFixed(2)}, ${at.z.toFixed(2)}), outside the den and the room`);
          }
        }
      }
    }
  }
  say(
    placed === bodies.length - underCreatures.length && underCreatures.length <= 3 && creatureSolids.length === 3 && escaped === 0,
    `${placed} of ${bodies.length} bodies stood in the den (${underCreatures.length} spot(s) under the baby dragon, its nest and its long book set apart, at most 3: ${underCreatures.join(' ') || 'none'}), ` +
      `${marches} marches (${headings.length} headings, 5 cm and the sprint stride): ${escaped} ended outside the den and the room`,
  );
  // Against each wall's drawn inner face: no deeper than the resolver's slack,
  // and some body got within 5 cm of it — so each heading measured its wall,
  // not something stood in front of it.
  say(
    deepest.every((d) => d <= RESOLVER_SLACK && d >= -0.05),
    `each wall stopped them at its drawn face — deepest a body's edge got past it: ${headings.map((heading, h) => `${heading.name} ${deepest[h]!.toFixed(3)} m`).join(', ')} ` +
      `(at most ${RESOLVER_SLACK}, and some body within 0.05 of every face)`,
  );
  note(`the den's floor x ${x0.toFixed(2)}..${x1.toFixed(2)}, z ${z0.toFixed(2)}..${z1.toFixed(2)} (body centres); its walls' inner faces x ${inner.west.toFixed(2)}, z ${inner.north.toFixed(2)} and ${inner.south.toFixed(2)}`);
}

/**
 * **THE DEN, DRAWN** (#719, the den from the Artist's Blender kit) — what is
 * drawn of the den is `libraryDen.glb`'s, and it stands on its bodies:
 *
 * - every mesh of the drawn den, and the lintel hung in the west wall, is a
 *   node of the kit (its own geometry, not a copy, not a primitive), its ink
 *   outline, or the niche books;
 * - each of the three walls, measured off its own mesh in the room: its face
 *   to the den is the layout's inner face, and at stations along it a point
 *   just behind the drawn face is solid and one just in front is clear — the
 *   wall is where it is drawn, and drawn where it is;
 * - the lintel is solid across its drawn box;
 * - the floor slab's top is the room's floor, its paint the room floor's own
 *   (LIGHT measures the den's floor with that paint), and her feet find it
 *   all across the den;
 * - every niche book stands behind a far wall's drawn face, none in the open
 *   den; the lanterns hang over her head at the top of her highest jump, and
 *   nothing in the den is a light.
 *
 * `LIBRARY_CHECK_REMOVE='den wall (north)'` takes the north wall's solid out
 * (the drawn wall stands on nothing); `LIBRARY_CHECK_MUTATE=undrawn-den-wall`
 * takes the drawn north wall out of the den (its solid, made from it at
 * build, stands for nothing).
 */
console.log("\nTHE DEN, DRAWN — the Artist's den, every drawn wall on its body, the lintel in its band, the floor under her feet, the books in the walls, the lanterns out of reach:");
{
  const shellOfDen = library.denShell;
  const model = shellOfDen.model;
  if (mutating('undrawn-den-wall')) {
    model.walls.north.removeFromParent();
    note("TOOK the Artist's drawn north wall out of the den, its body left, on purpose — this run must go red");
  }
  library.roomRoot.updateMatrixWorld(true);
  // Every mesh drawn for the den is the kit's own.
  const kitNodes = new Set<string>([...LIBRARY_DEN_ROOM_NODES, ...LIBRARY_DEN_LANTERN_NODES]);
  let kitMeshes = 0;
  let outlines = 0;
  const strangers: string[] = [];
  const drawnOf = new Map<string, Mesh>();
  /** How many times each kit node is drawn — the room's once each, the lantern's once per lantern. */
  const timesDrawn = new Map<string, number>();
  for (const root of [model.root, model.lintel]) {
    root.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      if (part === shellOfDen.books || part.name === 'library.den.shelfLamps') return;
      if (isOutlineMesh(part)) {
        outlines += 1;
        return;
      }
      if (kitNodes.has(part.name) && part.geometry === libraryDenPart(part.name).geometry) {
        kitMeshes += 1;
        timesDrawn.set(part.name, (timesDrawn.get(part.name) ?? 0) + 1);
        if (!drawnOf.has(part.name)) drawnOf.set(part.name, part);
        return;
      }
      strangers.push(part.name || '(unnamed)');
    });
  }
  say(
    strangers.length === 0 && kitMeshes >= LIBRARY_DEN_ROOM_NODES.length && model.lintel.parent === library.westWall,
    `the den is drawn from the Artist's kit: ${kitMeshes} meshes, each a libraryDen.glb node's own geometry (${LIBRARY_DEN_ROOM_NODES.length} room nodes, ${shellOfDen.lanterns.length} lanterns), ` +
      `${outlines} ink outline(s), the niche books, and ${strangers.length} anything else${strangers.length > 0 ? ` (${strangers.slice(0, 4).join(', ')})` : ''}; ` +
      `the lintel hangs in the west wall's group (${model.lintel.parent === library.westWall})`,
  );

  // Every room node drawn exactly once, and both lantern nodes once per
  // lantern — counted off the drawn den, never the constant lists.
  const roomCounts = LIBRARY_DEN_ROOM_NODES.map((name) => `${name} ${timesDrawn.get(name) ?? 0}`);
  const roomWrong = LIBRARY_DEN_ROOM_NODES.filter((name) => timesDrawn.get(name) !== 1);
  const lanternCounts = LIBRARY_DEN_LANTERN_NODES.map((name) => `${name} ${timesDrawn.get(name) ?? 0}`);
  const lanternWrong = LIBRARY_DEN_LANTERN_NODES.filter((name) => timesDrawn.get(name) !== shellOfDen.lanterns.length);
  say(
    roomWrong.length === 0 && lanternWrong.length === 0 && shellOfDen.lanterns.length === 2,
    `every node of the den kit is drawn as often as it should be, counted off the drawn den: room nodes once each (${roomCounts.join(', ')}), ` +
      `lantern nodes once per lantern for ${shellOfDen.lanterns.length} lanterns (${lanternCounts.join(', ')})` +
      (roomWrong.length + lanternWrong.length > 0 ? ` — WRONG: ${[...roomWrong, ...lanternWrong].join(', ')}` : ''),
  );
  // Seen: visible all the way up to the den's root (the lintel to the west
  // wall's group, which it hangs in), and the south wall the one wall hidden
  // — the camera's near side — so a swapped hide goes red either way.
  const shownUpTo = (mesh: Mesh | undefined, top: Object3D): boolean => {
    if (!mesh) return false;
    for (let at: Object3D | null = mesh; at && at !== top.parent; at = at.parent) if (!at.visible) return false;
    return true;
  };
  const seen = [
    { node: 'den-wallWest', top: model.root },
    { node: 'den-wallNorth', top: model.root },
    { node: 'den-floor', top: model.root },
    { node: 'den-lintel', top: library.westWall },
  ].map(({ node, top }) => ({ node, shown: shownUpTo(drawnOf.get(node), top) }));
  const southHidden = drawnOf.get('den-wallSouth') !== undefined && !shownUpTo(drawnOf.get('den-wallSouth'), model.root);
  say(
    seen.every((one) => one.shown) && southHidden,
    `the den is seen: ${seen.map((one) => `${one.node} ${one.shown ? 'visible' : 'HIDDEN'}`).join(', ')} up their parent chains; ` +
      `den-wallSouth ${southHidden ? 'hidden' : 'NOT hidden'} (the camera's near side, the one wall the game hides)`,
  );

  /** A mesh's own geometry, room-local — its outline and children left out. */
  const roomBox = (mesh: Mesh): Box3 => {
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
    box.min.x -= OX;
    box.max.x -= OX;
    box.min.y -= LIBRARY_FLOOR_Y; // flat-ok: heights over the reading room's own flat floor, off the sphere
    box.max.y -= LIBRARY_FLOOR_Y; // flat-ok: as above
    box.min.z -= OZ;
    box.max.z -= OZ;
    return box;
  };
  const inner = LIBRARY_DEN_INNER;
  const PROBE_IN = 0.05;
  const PROBE_R = 0.02;
  /** The height the face stations are asked at: a child's chest, between the niches' boards. */
  const PROBE_Y = 1;
  // Each wall: its face to the den, off its own mesh; the stretch of that face
  // the den sees (between the other walls' faces, or the room wall's); which
  // way is into the den.
  const walls = [
    { node: 'den-wallWest', what: 'west', axis: 'x' as const, face: (b: Box3): number => b.max.x, laidOut: inner.west, intoDen: 1, from: inner.north, to: inner.south },
    { node: 'den-wallNorth', what: 'north', axis: 'z' as const, face: (b: Box3): number => b.max.z, laidOut: inner.north, intoDen: 1, from: inner.west, to: -(LIBRARY_HALF_X + LIBRARY_WALL_HALF) },
    { node: 'den-wallSouth', what: 'south', axis: 'z' as const, face: (b: Box3): number => b.min.z, laidOut: inner.south, intoDen: -1, from: inner.west, to: -(LIBRARY_HALF_X + LIBRARY_WALL_HALF) },
  ];
  let stations = 0;
  for (const wall of walls) {
    const mesh = drawnOf.get(wall.node);
    if (!mesh) {
      say(false, `the den's ${wall.what} wall is not drawn (no '${wall.node}' in the den) — its body stands for nothing a child can see`);
      continue;
    }
    const box = roomBox(mesh);
    const face = wall.face(box);
    const behindSolid: string[] = [];
    const frontClear: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const along = wall.from + 0.4 + ((wall.to - wall.from - 0.8) * i) / 4;
      const at = (offset: number): [number, number] => (wall.axis === 'x' ? [face + offset * wall.intoDen, along] : [along, face + offset * wall.intoDen]);
      const [bx, bz] = at(-PROBE_IN);
      const [fx, fz] = at(PROBE_IN);
      stations += 1;
      if (bareAt(physics, OX + bx, LIBRARY_FLOOR_Y + PROBE_Y, OZ + bz, PROBE_R)) behindSolid.push(`(${bx.toFixed(2)}, ${bz.toFixed(2)})`);
      if (!bareAt(physics, OX + fx, LIBRARY_FLOOR_Y + PROBE_Y, OZ + fz, PROBE_R)) frontClear.push(`(${fx.toFixed(2)}, ${fz.toFixed(2)})`);
    }
    say(
      Math.abs(face - wall.laidOut) <= 0.005 && behindSolid.length === 0 && frontClear.length === 0,
      `the den's ${wall.what} wall, drawn: its face to the den at ${wall.axis} ${face.toFixed(3)} (the layout's ${wall.laidOut.toFixed(3)}, within 5 mm); at 5 stations along it ` +
        `${PROBE_IN} m behind the drawn face is solid (${behindSolid.length === 0 ? 'every one' : `NOT at ${behindSolid.join(' ')}`}) ` +
        // flat-ok: heights over the reading room's own flat floor, off the sphere
        `and ${PROBE_IN} m in front is clear (${frontClear.length === 0 ? 'every one' : `NOT at ${frontClear.join(' ')}`}); drawn ${box.max.y.toFixed(2)} m tall`,
    );
  }
  // The lintel: solid across its drawn box (#891: its solid is its drawing) —
  // a point 2 cm inside every face, and its middle.
  {
    const lintelMesh = drawnOf.get('den-lintel');
    if (!lintelMesh) {
      say(false, "the lintel over the den's doorway is not drawn (no 'den-lintel')");
    } else {
      const box = roomBox(lintelMesh);
      const inset = 0.02;
      const open: string[] = [];
      let asked = 0;
      for (const fx of [0, 0.5, 1]) {
        for (const fy of [0, 0.5, 1]) {
          for (const fz of [0, 0.5, 1]) {
            const x = box.min.x + inset + (box.max.x - box.min.x - 2 * inset) * fx;
            const y = box.min.y + inset + (box.max.y - box.min.y - 2 * inset) * fy;  // flat-ok: a box's own bounds, a sample point inside it, in the reading room's flat plate
            const z = box.min.z + inset + (box.max.z - box.min.z - 2 * inset) * fz;
            asked += 1;
            if (bareAt(physics, OX + x, LIBRARY_FLOOR_Y + y, OZ + z, 0.01)) open.push(`(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`);
          }
        }
      }
      say(
        open.length === 0,
        // flat-ok: heights over the reading room's own flat floor, off the sphere
        `the lintel, drawn y ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)}, x ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)}, z ${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)}, ` +
          `is solid at ${asked - open.length} of ${asked} points 2 cm inside its drawn faces${open.length > 0 ? ` — NOT at ${open.slice(0, 4).join(' ')}` : ''}`,
      );
    }
  }
  // The floor: the room's own boards, at the room's floor, under her feet all across the den.
  {
    const slab = drawnOf.get('den-floor');
    const roomFloor = library.roomRoot.getObjectByName('library.floor');
    if (!slab || !(roomFloor instanceof Mesh)) {
      say(false, `the den's floor slab (${slab ? 'drawn' : 'NOT drawn'}) or the room's floor (${roomFloor ? 'found' : 'NOT found'}) is missing — nothing measured`);
    } else {
      const box = roomBox(slab);
      let feet = 0;
      let off = 0;
      for (let i = 0; i < 3; i += 1) {
        for (let j = 0; j < 3; j += 1) {
          const x = inner.west + 0.3 + ((-(LIBRARY_HALF_X + LIBRARY_WALL_HALF) - inner.west - 0.6) * i) / 2;
          const z = inner.north + 0.3 + ((inner.south - inner.north - 0.6) * j) / 2;
          feet += 1;
          const under = physics.groundBelow(OX + x, LIBRARY_FLOOR_Y + 0.5, OZ + z, 1);
          if (!under || Math.abs(under.y - LIBRARY_FLOOR_Y) > 1e-4) off += 1;
        }
      }
      say(
        // flat-ok: heights over the reading room's own flat floor, off the sphere
        Math.abs(box.max.y) <= 0.001 && slab.material === roomFloor.material && off === 0,
        // flat-ok: as above
        `the den's floor slab is drawn with its top at the room's floor (${box.max.y.toFixed(4)} m), in the room floor's own paint (${slab.material === roomFloor.material}: LIGHT's den cells measure that paint), ` +
          `x ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)}, z ${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)}; her feet find it at ${feet - off} of ${feet} points across the den`,
      );
    }
  }
  // The niche books: behind a far wall's drawn face, every one.
  {
    const books = shellOfDen.books;
    books.geometry.computeBoundingBox();
    const instance = new Matrix4();
    let inOpen = 0;
    let nearest = -Infinity;
    for (let i = 0; i < books.count; i += 1) {
      books.getMatrixAt(i, instance);
      const box = books.geometry.boundingBox!.clone().applyMatrix4(new Matrix4().multiplyMatrices(books.matrixWorld, instance));
      const maxX = box.max.x - OX;
      const maxZ = box.max.z - OZ;
      // How far past its wall's drawn face the book reaches into the den (negative: behind it).
      const past = Math.min(maxX - inner.west, maxZ - inner.north);
      nearest = Math.max(nearest, past);
      if (past > 0) inOpen += 1;
    }
    say(
      books.count >= 300 && inOpen === 0,
      `${books.count} books line the den's niches (at least 300 wanted), ${inOpen} standing in the open den: the nearest any comes to its wall's drawn face is ${(-nearest).toFixed(3)} m behind it`,
    );
  }
  // The lanterns: over her head at the top of her highest jump, so only a
  // flier meets one — and each is solid where it is drawn, from its lowest
  // point to its top (anything drawn is solid); nothing in the den is a light.
  {
    const head = JUMP_APEX_HEIGHT + KID_HEIGHT;
    // flat-ok: heights over the reading room's own flat floor, off the sphere
    const lowest = Math.min(...shellOfDen.lanterns.map((lantern) => new Box3().setFromObject(lantern).min.y - LIBRARY_FLOOR_Y));
    let lights = 0;
    library.denRoot.traverse((part) => {
      if ((part as { isLight?: boolean }).isLight) lights += 1;
    });
    say(
      shellOfDen.lanterns.length === 2 && lowest > head && lights === 0,
      `${shellOfDen.lanterns.length} lanterns hang with their lowest point ${lowest.toFixed(2)} m up, over her head at the top of her highest jump (${JUMP_APEX_HEIGHT.toFixed(2)} + ${KID_HEIGHT.toFixed(2)} = ${head.toFixed(2)} m); ` +
        `${lights} light(s) in the den (the room's pools are spent)`,
    );
    shellOfDen.lanterns.forEach((lantern, index) => {
      const solid = shellOfDen.lanternSolids[index];
      const drawn = new Box3().setFromObject(lantern, true);
      if (!solid?.collider) {
        say(false, `lantern ${index + 1} has no solid — drawn, and a flier passes through it`);
        return;
      }
      // Its drawn middle is solid (#891: its solid is its drawing).
      const middle = drawn.getCenter(new Vector3());
      const solidMiddle = !bareAt(physics, middle.x, middle.y, middle.z, 0.01);
      // A flier at the lantern's height — her body's middle at its middle, where
      // her body is its full width (#891: a capsule, round at the feet) —
      // marched at it, stops at its front; the CONTROL, over its top, passes
      // over its plan — so the march can tell a lantern from none, and the
      // solid is the lantern, not a pillar to the floor.
      // Straight at its wall from 1.5 m out in front of it: the west wall's
      // lanterns are marched west, the north wall's north.
      const centre = { x: (drawn.min.x + drawn.max.x) / 2 - OX, z: (drawn.min.z + drawn.max.z) / 2 - OZ };
      const onWest = Math.abs(centre.x - inner.west) < Math.abs(centre.z - inner.north);
      const dx = onWest ? -1 : 0;
      const dz = onWest ? 0 : -1;
      const from = (feet: number): Vector3 =>
        new Vector3(OX + centre.x - dx * 1.5, LIBRARY_FLOOR_Y + feet, OZ + centre.z - dz * 1.5);
      /** How far her edge is from the lantern's drawn plan (negative: inside it). */
      const gapTo = (p: Vector3): number => {
        const qx = Math.max(drawn.min.x - p.x, 0, p.x - drawn.max.x);
        const qz = Math.max(drawn.min.z - p.z, 0, p.z - drawn.max.z);
        return Math.hypot(qx, qz) - PLAYER_RADIUS;
      };
      // flat-ok: the lantern's own drawn heights over the reading room's flat floor
      const atHeight = (drawn.min.y + drawn.max.y) / 2 - LIBRARY_FLOOR_Y - KID_HEIGHT / 2;
      // flat-ok: as above
      const overTop = drawn.max.y - LIBRARY_FLOOR_Y + OVER_A_TOP;
      /** The nearest her edge came to the lantern's plan over the whole march (negative: over it). */
      const nearest = (feet: number, step: number): number => {
        let least = Infinity;
        marchAt(from(feet), dx, dz, step, 12, (p) => {
          least = Math.min(least, gapTo(p));
        });
        return least;
      };
      const ends = [0.05, PLAYER_LONGEST_STEP].map((step) => nearest(atHeight, step));
      const control = nearest(overTop, 0.05);
      say(
        solidMiddle && ends.every((gap) => gap >= -RESOLVER_SLACK) && control < -RESOLVER_SLACK,
        `lantern ${index + 1}: solid at its drawn middle (${solidMiddle}); ` +
          `a flier, feet at ${atHeight.toFixed(2)} m (her middle at the lantern's), marched straight at it comes no nearer than ${ends.map((gap) => gap.toFixed(3)).join(' and ')} m to its drawn plan (5 cm and the sprint stride); ` +
          `CONTROL: feet over its top at ${overTop.toFixed(2)} m she passes over it (${control.toFixed(3)} m, inside its plan at the nearest)`,
      );
    });
  }
  note(`THE DEN, DRAWN: ${stations} face stations on 3 walls; the walls' solids are their drawings, and the drawings the layout's (libraryDenPlacement holds the kit to it within 5 mm as it loads)`);
}

console.log("\nLINTEL — over the den's doorway: a flier stops at it, at every height nobody slips between it and the shut shelf, and a walker passes under it:");
{
  if (mutating('no-lintel')) {
    physics.removeSolid(library.lintel);
    physics.stepWorld();
    note("REMOVED the lintel over the den's doorway on purpose — this run must go red");
  }
  const caseTop = libraryBookcaseSize(LIBRARY_SECRET_BOOKCASE.kind).height;
  const throughZ = OZ + LIBRARY_SECRET_BOOKCASE.at.z;
  const start = (feet: number): Vector3 => new Vector3(OX - 16, LIBRARY_FLOOR_Y + feet, throughZ);
  /** Marched west through the doorway's middle at a height (its clearance over the floor); where it ended, room-local x. */
  const westAt = (feet: number, step: number): number => marchAt(start(feet), -1, 0, step).x - OX;
  /** Stopped with her edge on the lintel's (the wall's) inner face, less the resolver's slack. */
  const atLintel = -LIBRARY_INNER_X + PLAYER_RADIUS - RESOLVER_SLACK;
  /** Where the shut shelf's front stops a walker, less the slack: a flier ending west of this cleared the shelf. */
  const atShelf = LIBRARY_SECRET_BOOKCASE.at.x + bookcaseFrontOut(LIBRARY_SECRET_BOOKCASE) + PLAYER_RADIUS - RESOLVER_SLACK;
  const flier = caseTop + SHELF_LAMP_TOP + 0.8;
  for (const step of [0.05, PLAYER_LONGEST_STEP]) {
    const end = westAt(flier, step);
    say(
      end >= atLintel && end < atShelf,
      `a flier at ${flier.toFixed(2)} m (0.8 over the lamp on the shut shelf's top), marched west at ${step.toFixed(2)} m a step from x −16, stops at x ${end.toFixed(2)}: ` +
        `at the lintel (at least ${atLintel.toFixed(2)}), and past where the shut shelf stops a walker (${atShelf.toFixed(2)}) — so she cleared the shelf and met the lintel`,
    );
  }
  // The lintel's top is the wall's own top — one owner, read back off the
  // physics world: a ray down onto the lintel's middle and onto each west
  // span's. Every room wall has its real top since PR #722 (nothing drawn
  // carries a flag for one), so over the wall's top the room holds no flier
  // anywhere, and the lintel can hold her exactly as high as the wall beside
  // it does, no higher and no lower.
  const wallX = OX - LIBRARY_HALF_X;
  const [gapNorth, gapSouth] = libraryDenGap();
  const topOver = (z: number): number => physics.groundBelow(wallX, ROOM_CEILING_UNDERSIDE - SKIN, OZ + z, ROOM_CEILING_UNDERSIDE - LIBRARY_FLOOR_Y + 5)?.y ?? Number.NaN;
  const lintelTop = topOver((gapNorth + gapSouth) / 2);
  const spanTops = [(-LIBRARY_HALF_Z + gapNorth) / 2, (gapSouth + LIBRARY_HALF_Z) / 2].map(topOver);
  /** The west wall's own top — the reference every height below is taken from, so a lintel built wrong cannot move the ruler it is measured with. */
  const wallTop = spanTops.every((top) => Number.isFinite(top)) ? spanTops[0]! : Number.NaN;
  say(
    Number.isFinite(wallTop) && spanTops.every((top) => Math.abs(top - lintelTop) < 1e-3),
    `the lintel's top is the west wall's own: ${lintelTop.toFixed(3)} m, against the wall's two spans either side of the doorway at ` +
      `${spanTops.map((top) => top.toFixed(3)).join(', ')} m (a ray down onto each, within 1 mm)`,
  );
  if (!Number.isFinite(wallTop)) throw new Error("LINTEL: the west wall has no top to measure the lintel against — no solid under a ray down onto it");
  // Every height the wall itself holds a flier at — measured on the plain west
  // wall (its south span, well clear of the doorway), from the floor up, both
  // strides: her body steps up onto a top within a step of her feet (#891),
  // flying or not, so the wall holds her up to about a step under its top.
  // The shut shelf holds whoever is below its top, the lintel whoever is above
  // its base, and the two meet — no height the wall holds slips between them.
  const plainZ = (LIBRARY_SECRET_BOOKCASE.at.z + LIBRARY_DEN_DOOR_HALF + LIBRARY_HALF_Z) / 2;
  const outside = -(LIBRARY_HALF_X + LIBRARY_WALL_HALF) - PLAYER_RADIUS;
  const plainHolds = (feet: number): boolean =>
    [0.05, PLAYER_LONGEST_STEP].every((step) => marchAt(new Vector3(OX - 16, LIBRARY_FLOOR_Y + feet, OZ + plainZ), -1, 0, step).x - OX >= outside);
  let wallHolds = Number.NaN;
  for (let i = 0; i * 0.05 <= wallTop - LIBRARY_FLOOR_Y; i += 1) {
    if (!plainHolds(i * 0.05)) break;
    wallHolds = i * 0.05;
  }
  const held = Number.isFinite(wallHolds) ? wallHolds : 0;
  const heights = Math.floor(held / 0.05 + 1e-6);
  let furthest = { x: Infinity, feet: 0 };
  let swept = 0;
  // Jim, 8 December 2026: *"she may stand on anything she can climb"* — and her body steps up a top within
  // BUILDING_STEP_UP of her feet, flying or not. So a flier whose feet are within a step of the wall's top
  // mounts it (9 Dec 2026, seed 5: the march at 5.00 m, 0.20 m under the top, ends at x -17.23, 0.12 m past
  // the face, standing on the lintel) — only heights more than a step under the top are asked to stop at the
  // face; the ones inside the step are asked above not to get past the wall's outer face (`plainHolds`).
  const mountsAbove = wallTop - LIBRARY_FLOOR_Y - BUILDING_STEP_UP;
  for (let i = 0; i <= heights; i += 1) {
    const feet = i * 0.05;
    if (feet > mountsAbove) break;
    for (const step of [0.05, PLAYER_LONGEST_STEP]) {
      swept += 1;
      const end = westAt(feet, step);
      if (end < furthest.x) furthest = { x: end, feet };
    }
  }
  say(
    heights >= 60 && swept >= 120 && furthest.x >= atLintel,
    `${swept} marches at every height from the floor to ${Math.min(heights * 0.05, mountsAbove).toFixed(2)} m (a step, ${BUILDING_STEP_UP} m, under the wall's top: above it she steps onto the top; the plain west wall holds a flier to ${(heights * 0.05).toFixed(2)} m, ${(wallTop - LIBRARY_FLOOR_Y - held).toFixed(2)} m under its top), 5 cm apart, both strides: ` +
      `the furthest west any got is x ${furthest.x.toFixed(2)} (at ${furthest.feet.toFixed(2)} m), at least ${atLintel.toFixed(2)} — ` +
      `the shut shelf holds her below its top at ${caseTop.toFixed(2)} m, the lintel from there up to the wall's top at ${wallTop.toFixed(2)} m`,
  );
  // CONTROL — over the wall's top: a flier whose feet clear the top passes
  // the lintel and the plain west wall alike, so the lintel's ceiling is the
  // wall's, not a hole of its own. The plain wall is marched at the south
  // span, well clear of the doorway.
  const over = wallTop - LIBRARY_FLOOR_Y + 0.05;
  const overLintel = westAt(over, 0.05);
  const overWall = marchAt(new Vector3(OX - 16, LIBRARY_FLOOR_Y + over, OZ + plainZ), -1, 0, 0.05).x - OX;
  say(
    overLintel < outside && overWall < outside,
    `CONTROL, a flier at ${over.toFixed(2)} m (5 cm over the wall's top): she passes over the lintel (to x ${overLintel.toFixed(2)}) ` +
      `and over the plain west wall at z ${plainZ.toFixed(2)} (to x ${overWall.toFixed(2)}) alike — the lintel ends where the wall does`,
  );
  // CONTROL — the shut shelf's solid out, the doorway as the open shelf will
  // leave it (plan Step 12): a walker passes under the lintel into the den,
  // and the flier still stops at it. So the lintel is over the doorway, not
  // in it, and what stopped the flier above was the lintel, not the shelf.
  const leaf = library.secretShelf.solid;
  const leafWasOut = removedOnPurpose.size > 0 && [...removedOnPurpose].some((solid) => solid.solid === leaf);
  if (!leafWasOut) physics.setMoverEnabled(leaf, false);
  physics.stepWorld();
  try {
    const walker = westAt(0, 0.05);
    const alone = westAt(flier, 0.05);
    say(
      libraryDenContains(walker, LIBRARY_SECRET_BOOKCASE.at.z) && walker < outside && alone >= atLintel,
      `CONTROL, the shut shelf's solid out: a walker on the floor passes under the lintel into the den (to x ${walker.toFixed(2)}), ` +
        `and the flier at ${flier.toFixed(2)} m still stops at x ${alone.toFixed(2)} — the lintel alone holds her`,
    );
  } finally {
    if (!leafWasOut) physics.setMoverEnabled(leaf, true);
    physics.stepWorld();
  }
}

console.log('\nLANDING — her feet find every solid top across its drawn footprint:');
{
  // #891: every solid is its drawing — a chair's seat its drawn cushion, a
  // cushion the hull round its drawing — so a foot put down over a piece lands
  // on **that piece's own solid**, at or under the top its footprint records
  // (the drawing's highest point), never on the floor through it and never on
  // air over it. Asked as a ray straight down onto the first solid, which
  // says what it met (`Physics.infoOf`).
  let points = 0;
  let missed = 0;
  let controls = 0;
  let controlWrong = 0;
  let shared = 0;
  const firstMiss: string[] = [];
  const firstControl: string[] = [];
  const standables = library.standables;
  /** Where a bookcase's own lamp is, along its top and out over its books: a foot put down there meets the lamp first. */
  const atItsLamp = (what: string, u: number, v: number): boolean => {
    const spec = LIBRARY_BOOKCASES.find((candidate) => what === `bookcase ${candidate.id}`);
    if (!spec) return false;
    const yaw = (spec.facing * Math.PI) / 180;
    const along = Math.abs((u - spec.at.x) * Math.cos(yaw) - (v - spec.at.z) * Math.sin(yaw));
    const out = (u - spec.at.x) * Math.sin(yaw) + (v - spec.at.z) * Math.cos(yaw) - bookcaseFrontOut(spec);
    const reach = (at: number): boolean => at > -0.16 && at < 0.56;
    // A stack's lamp is along its middle.
    return along < SHELF_LAMP_LENGTH / 2 + 0.01 && reach(spec.kind === 'stack' ? out + bookcaseFrontOut(spec) + SHELF_LAMP_OUT : out);
  };
  let lamps = 0;
  /**
   * **Where the DRAWING is over a point**: the height of the highest drawn triangle of `what`'s body mesh straight
   * over room-local `(u, v)`, or `null` with none — a rolled chair's footprint is its plan box, and the box's edges and
   * corners are not drawn: a foot put down there is on the floor, rightly (9 Dec 2026, seed 5: 162 of 7678 "missed",
   * every one the story chair's, at the seat's rounded front edge, 0.01 m inside the box).
   */
  const lander = new Raycaster();
  /** The drawn object of a piece whose plan is not its footprint: a chair's baked body, the dragon's nest and the cat's pile (stacks of books: a footprint is the circle or box round the furthest corner, not the drawing). */
  const drawnRootOf = (what: string): Object3D | null => (what === DRAGON_NEST_SOLID ? library.den.nest.root : what === CAT_PILE_SOLID ? library.cat.pile.root : scene.getObjectByName(`library.${what}.body`) ?? null);
  const drawnTopOver = (what: string, u: number, v: number): number | null => {
    const mesh = drawnRootOf(what);
    if (!mesh) return null;
    // flat-ok: a ray straight down in the reading room's own flat space (up is +Y inside the building, as for every chair it is cast at)
    lander.set(new Vector3(OX + u, LIBRARY_FLOOR_Y + 4, OZ + v), new Vector3(0, -1, 0));
    const hit = lander.intersectObject(mesh, true).find((hit) => (hit.object as Mesh).renderOrder >= 0);
    return hit ? hit.point.y - LIBRARY_FLOOR_Y : null;
  };
  let undrawn = 0;
  /** Does any other solid's drawn footprint cover room-local (x, z)? Where two overlap (a lamp on a desk), her feet rest on whichever is higher. */
  const coveredByAnother = (x: number, z: number, except: (typeof standables)[number]): boolean =>
    standables.some((other) => other !== except && footprintCovers(other.footprint, x, z));
  for (const standable of standables) {
    for (const [u, v] of grid(standable.footprint, 0)) {
      if (coveredByAnother(u, v, standable)) {
        shared += 1;
        continue;
      }
      if (atItsLamp(standable.what, u, v)) {
        lamps += 1;
        continue;
      }
      const under = solidUnder(OX + u, OZ + v, standable.top + 0.1);
      // The night window's sill stands out over the back of the seat under it, and her feet meet it first.
      if (standable.what === 'window seat' && under.what === 'night window') {
        shared += 1;
        continue;
      }
      // A piece standing on this one that nobody can stand on (a lamp, its crown a finial's point,
      // so it is no `standable` and covers no footprint above) is met first by a foot put down over
      // it: left to it, as a standable lamp would be.
      if (!isOwnSolid(standable.what, under.what) && under.top >= standable.top - FEET_TOLERANCE && library.footprints.some((f) => f.what === under.what && !standables.some((other) => other.what === f.what))) {
        shared += 1;
        continue;
      }
      // A piece with a drawn mesh (a chair): only where the drawing is. Over its plan box where nothing is drawn she is on the floor.
      if (drawnRootOf(standable.what)) {
        // ...and not within 4 cm of a box's edge, where a roll's tip is drawn at a grazing angle and the physics' ray and
        // the drawing's land a millimetre apart (the arms' fronts, the seat's front edge: 1 cm in).
        if (drawnTopOver(standable.what, u, v) === null || (!('radius' in standable.footprint) && -outsideBox(standable.footprint, u, v) < 0.04)) {
          undrawn += 1;
          continue;
        }
      }
      points += 1;
      if (!isOwnSolid(standable.what, under.what) || under.top > standable.top + FEET_TOLERANCE) {
        missed += 1;
        if (firstMiss.length < 6) firstMiss.push(`${standable.what} at (${u.toFixed(2)}, ${v.toFixed(2)}): landed at ${under.top.toFixed(3)} on '${under.what}', its top is ${standable.top.toFixed(3)}`);
      }
    }
    // The control: a ring just outside the drawn footprint is not the piece's own solid.
    for (const [u, v] of grid(standable.footprint, 0.1)) {
      if (coveredByAnother(u, v, standable) || atItsLamp(standable.what, u, v)) continue;
      controls += 1;
      const under = solidUnder(OX + u, OZ + v, standable.top + 0.1);
      // On the piece's own solid over its own drawing (another part of the same chair: its arm, its back) is right.
      if (isOwnSolid(standable.what, under.what) && !(drawnRootOf(standable.what) && drawnTopOver(standable.what, u, v) !== null)) {
        controlWrong += 1;
        if (firstControl.length < 6) firstControl.push(`${standable.what} at (${u.toFixed(2)}, ${v.toFixed(2)}), 0.1 m outside: landed at ${under.top.toFixed(3)} on its own solid`);
      }
    }
  }
  for (const line of firstMiss) say(false, line);
  say(standables.length >= 10 && missed === 0, `${standables.length} tops, ${points} landings across their drawn footprints: ${missed} missed their own solid or landed over its top`);
  for (const line of firstControl) say(false, line);
  say(controls > 0 && controlWrong === 0, `CONTROL: ${controls} landings 0.1 m outside a footprint met something else — the floor or another piece (${controlWrong} met the piece's own solid)`);
  // The secret shelf (#719) registers two tops and only one is ever in the
  // world: shut, the case's is somewhere to land and the open leaf's is den
  // floor nobody can reach. `Library.standables` says so, or the landings
  // above would have asked the air to hold her.
  const shutTop = standables.some((s) => s.what === `bookcase ${LIBRARY_SECRET_BOOKCASE.id}`);
  const openTop = standables.some((s) => s.what === SECRET_LEAF_OPEN);
  const openRegistered = library.footprints.some((s) => s.what === SECRET_LEAF_OPEN);
  say(
    shutTop && !openTop && openRegistered,
    `the secret shelf's shut top is in the world and its open one (registered: ${openRegistered}) is not — only the state the leaf is in is somewhere to land`,
  );
  note(`${undrawn} point(s) over a chair's plan box where nothing is drawn (its rounded edges), left to the floor; ${shared} point(s) shared by two solids (a lamp on a desk or a table) left to the higher one; ${lamps} point(s) at a bookcase's own lamp, left to it; the tops: ${standables.map((s) => `${s.what} ${s.top.toFixed(2)}`).join(', ')}`);
}

/**
 * **What a foot put down at a point meets** (#891): a ray straight down from
 * `(x, fromY, z)` onto the first solid — its name (`Physics.infoOf`) and its
 * height over the floor; `'nothing'` at `-Infinity` with nothing under it.
 * People are not in the way.
 */
function solidUnder(x: number, z: number, fromY: number): { what: string; top: number } {
  const hit = physics.groundBelow(x, LIBRARY_FLOOR_Y + fromY, z, fromY + 2);
  if (!hit) return { what: 'nothing', top: Number.NEGATIVE_INFINITY };
  return { what: physics.infoOf(hit.collider)?.what ?? 'an unnamed solid', top: hit.y - LIBRARY_FLOOR_Y };
}

/** Is `met` the solid of the piece a footprint record names? The secret shelf's records (the shut case, the open leaf) are one moving solid. */
function isOwnSolid(record: string, met: string): boolean {
  if (record === `bookcase ${LIBRARY_SECRET_BOOKCASE.id}` || record === SECRET_LEAF_OPEN) return met === 'the secret shelf';
  return met === record;
}

/**
 * **The solid top under a point** (#891): a ray straight down from
 * `(x, fromY, z)` onto the first solid it meets — the drawing itself, where
 * a foot put down there comes to rest — or `-Infinity` with nothing under it.
 * People are not in the way.
 */
function topUnder(x: number, z: number, fromY: number): number {
  return physics.groundBelow(x, fromY, z, fromY - LIBRARY_FLOOR_Y + 2)?.y ?? Number.NEGATIVE_INFINITY;
}

/** Does a solid's drawn footprint cover room-local (x, z)? */
function footprintCovers(footprint: (typeof library.standables)[number]['footprint'], x: number, z: number): boolean {
  if ('radius' in footprint) return Math.hypot(x - footprint.x, z - footprint.z) <= footprint.radius;
  return outsideBox(footprint, x, z) <= 0;
}

/** A grid of room-local points across a footprint, or a ring `grow` outside it. */
function grid(footprint: (typeof library.standables)[number]['footprint'], grow: number): [number, number][] {
  const out: [number, number][] = [];
  if ('radius' in footprint) {
    const r = footprint.radius;
    if (grow > 0) {
      for (let k = 0; k < 16; k += 1) {
        const a = (k / 16) * Math.PI * 2;
        out.push([footprint.x + Math.cos(a) * (r + grow), footprint.z + Math.sin(a) * (r + grow)]);
      }
      return out;
    }
    // Rings across the disc, its rim (at 95%) included. Not 98%: a cushion is drawn as a 12-sided drum, its footprint
    // radius is the circumradius, and between two corners the flat side stands at cos 15 degrees = 96.6% of it — 6 of
    // the 12 rim points at 98% were 0.4 cm outside the drawing (9 Dec 2026: 97 "missed", all cushions, landing on the floor).
    out.push([footprint.x, footprint.z]);
    for (const fraction of [0.33, 0.66, 0.95]) {
      for (let k = 0; k < 12; k += 1) {
        const a = (k / 12) * Math.PI * 2;
        out.push([footprint.x + Math.cos(a) * r * fraction, footprint.z + Math.sin(a) * r * fraction]);
      }
    }
    return out;
  }
  const yaw = (footprint.facing * Math.PI) / 180;
  const along = (a: number, o: number): [number, number] => [footprint.x + a * Math.cos(yaw) + o * Math.sin(yaw), footprint.z - a * Math.sin(yaw) + o * Math.cos(yaw)];
  if (grow > 0) {
    const hl = footprint.halfLength + grow;
    const hd = footprint.halfDepth + grow;
    for (let i = -6; i <= 6; i += 1) {
      out.push(along((i / 6) * hl, hd), along((i / 6) * hl, -hd));
      out.push(along(hl, (i / 6) * hd), along(-hl, (i / 6) * hd));
    }
    return out;
  }
  for (let i = -6; i <= 6; i += 1) {
    for (let j = -6; j <= 6; j += 1) out.push(along((i / 6) * footprint.halfLength * 0.98, (j / 6) * footprint.halfDepth * 0.98));
  }
  return out;
}

console.log('\nFACADE — the building marched at from 48 bearings, at 5 cm and the sprint stride:');
{
  const frame = library.frame;
  const plan = library.plan;
  const local = new Vector3();
  // **The building as drawn** (`library.exterior`: walls, columns, entablature, pediment, roof, the plinth and its
  // steps): the cella, the portico and the plinth are measured on these triangles, not on the plan numbers
  // read through the leaning frame — which put her edge 0.328 m inside the cella, 0.293 m inside the masonry of the
  // portico and 0.074 m in the plinth (9 Dec 2026, seed 5) while the controller rests her a skin off the mesh.
  const exterior = new TriangleGrid(bodyTriangles(scene.getObjectByName('library.exterior') ?? undefined));
  say(exterior.depthAt(new Vector3(frame.x, 0, frame.z)) > -Infinity, 'the library\'s drawn exterior was found in the scene (the facade is measured on its triangles)');
  /**
   * Building-local plan point of a world point, **read at the building's own
   * base** — where its colliders' feet are. The building leans (tan up to
   * ~0.4), so a plan point read at some other height (world y 0 is metres
   * above the ground out on the sphere's curve) slides across the building by
   * that height times the lean: read at y 0, a sprinter stopped on the door
   * leaves once measured 1.3 m "inside" them.
   */
  const toPlan = (x: number, z: number): Vector3 => frame.toLocal(x, frame.surfaceY(x, z, 0, () => true) ?? 0, z, local);
  /**
   * **Her feet in the building's own frame** (#891): her body stands along
   * the building's up, as the building does, so her plan point is read at her
   * feet — not at the building's base, which slides it across the plan by the
   * lean times her height over the base (0.27 m a metre at this seed's lean).
   */
  const feetInPlan = (p: Vector3): Vector3 => frame.toLocal(p.x, p.y, p.z, local);
  /**
   * **Her body's half-width at `h` over her feet**: a capsule, round at the
   * feet — its full radius from a radius up, narrower below. The edge of a
   * stone `h` over her feet meets her there, not at her full radius.
   */
  const bodyRadiusAt = (h: number): number => (h >= PLAYER_RADIUS ? PLAYER_RADIUS : h <= 0 ? 0 : Math.sqrt(PLAYER_RADIUS ** 2 - (PLAYER_RADIUS - h) ** 2));
  /** How far a body's edge is into the cella's drawn extent (the recess excepted), or into a column — her feet `p`, the cella and the columns taller than she is. */
  const intoSolid = (p: Vector3): { depth: number; what: string; lx: number; lz: number } => {
    feetInPlan(p);
    const inRecess = Math.abs(local.x) < plan.doorHalf && local.z > plan.recessBackZ;
    let depth = -Infinity;
    let what = '';
    if (!inRecess) {
      const dx = Math.abs(local.x) - plan.cellaHalfX;
      const dz = Math.max(plan.cellaBackZ - local.z, local.z - plan.cellaFrontZ);
      const outside = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
      depth = PLAYER_RADIUS - (outside > 0 ? outside : Math.max(dx, dz));
      what = 'the cella';
    }
    for (const [i, column] of plan.columns.entries()) {
      const d = PLAYER_RADIUS - (Math.hypot(local.x - column.x, local.z - column.z) - column.radius);
      if (d > depth) {
        depth = d;
        what = `column ${i + 1}`;
      }
    }
    const planDepth = depth;
    void planDepth;
    return { depth: exterior.depthAt(p), what, lx: local.x, lz: local.z };
  };
  const corners = [
    { name: 'back west', x: -plan.cellaHalfX, z: plan.cellaBackZ },
    { name: 'back east', x: plan.cellaHalfX, z: plan.cellaBackZ },
    { name: 'front west', x: -plan.cellaHalfX, z: plan.cellaFrontZ },
    { name: 'front east', x: plan.cellaHalfX, z: plan.cellaFrontZ },
    { name: 'mouth west', x: -plan.doorHalf, z: plan.cellaFrontZ },
    { name: 'mouth east', x: plan.doorHalf, z: plan.cellaFrontZ },
  ];
  const atCorner = new Map<string, number>(corners.map((corner) => [corner.name, -Infinity]));
  let deepest = { depth: -Infinity, what: '', bearing: 0 };
  let reachedShell = 0;
  let marches = 0;
  for (let i = 0; i < 48; i += 1) {
    const bearing = frame.yaw + (i / 48) * Math.PI * 2;
    for (const step of [0.05, PLAYER_LONGEST_STEP]) {
      marches += 1;
      const from = onGround(frame.x + Math.sin(bearing) * 16, frame.z + Math.cos(bearing) * 16);
      let closest = Infinity;
      march(physics, from, new Vector3(frame.x, 0, frame.z), step, 20, (p) => {
        const into = intoSolid(p);
        if (into.depth > deepest.depth) deepest = { depth: into.depth, what: into.what, bearing: (i / 48) * 360 };
        if (into.what === 'the cella') {
          for (const corner of corners) {
            if (Math.hypot(into.lx - corner.x, into.lz - corner.z) < PLAYER_RADIUS + 1) atCorner.set(corner.name, Math.max(atCorner.get(corner.name)!, into.depth));
          }
        }
        closest = Math.min(closest, Math.hypot(p.x - frame.x, p.z - frame.z));
      });
      if (closest < Math.hypot(plan.plinthHalfX, plan.stepFrontZ) + 1.5) reachedShell += 1;
    }
  }
  say(deepest.depth <= MESH_ALLOWANCE, `deepest a body's edge got into the drawn building at the cella or a column: ${deepest.depth.toFixed(3)} m (${deepest.what}, ${deepest.bearing.toFixed(0)}° round from the door), allowance ${MESH_ALLOWANCE.toFixed(3)}`);
  say(reachedShell >= marches * 0.75, `${reachedShell} of ${marches} marches reached the building (the rest met a neighbour or the doorway)`);
  note(`deepest per outside corner: ${corners.map((corner) => `${corner.name} ${Number.isFinite(atCorner.get(corner.name)!) ? atCorner.get(corner.name)!.toFixed(3) : 'not reached'}`).join(', ')}`);

  // Square at the plinth's sides and back, from the lawn: she stops at its drawn
  // edge — **wherever it stands proud of the ground she walks up on.** Every
  // solid has its real top now (17 Oct 2026): where the hillside rises to the
  // plinth's own top, there is no edge to stop her and she walks onto the stone
  // as onto a step, which is the physics, not a hole. So a body counts as *in*
  // the stone only with the stone's top more than the clearance grace over her
  // feet — sinking into it, the fault this clause is for.
  let edgeMarches = 0;
  let steppedOnto = 0;
  let worstEdge = { depth: -Infinity, at: '' };
  /** How far her body's edge is into the plinth's stone, at the height its top meets her ({@link bodyRadiusAt}). */
  const intoPlinth = (p: Vector3): number => {
    feetInPlan(p);
    const dx = Math.abs(local.x) - plan.plinthHalfX;
    const dz = Math.max(plan.plinthBackZ - local.z, local.z - plan.stepFrontZ);
    const outside = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
    const top = local.z > plan.stepBackZ ? plan.stepTop : plan.plinthTop;
    void top;
    void outside;
    return exterior.depthAt(p);
  };
  const approaches: { from: { x: number; z: number }; to: { x: number; z: number }; at: string }[] = [];
  for (let z = plan.plinthBackZ + 0.4; z <= plan.stepFrontZ - 0.4; z += 0.8) {
    for (const side of [-1, 1]) {
      approaches.push({ from: { x: side * (plan.plinthHalfX + 3), z }, to: { x: 0, z }, at: `${side < 0 ? 'west' : 'east'} side, ${z.toFixed(1)} along` });
    }
  }
  for (let x = -plan.plinthHalfX + 0.4; x <= plan.plinthHalfX - 0.4; x += 0.8) {
    approaches.push({ from: { x, z: plan.plinthBackZ - 3 }, to: { x, z: 0 }, at: `the back, ${x.toFixed(1)} across` });
  }
  // And head-on at the plinth's two back corners, where its edges meet.
  for (const side of [-1, 1]) {
    approaches.push({
      from: { x: side * (plan.plinthHalfX + 3), z: plan.plinthBackZ - 3 },
      to: { x: side * plan.plinthHalfX, z: plan.plinthBackZ },
      at: `the back ${side < 0 ? 'west' : 'east'} corner, head on`,
    });
  }
  for (const approach of approaches) {
    const from = frame.foot(approach.from.x, approach.from.z);
    const to = frame.foot(approach.to.x, approach.to.z);
    for (const step of [0.05, PLAYER_LONGEST_STEP]) {
      edgeMarches += 1;
      march(physics, onGround(from.x, from.z), new Vector3(to.x, 0, to.z), step, 5, (p) => {
        const depth = intoPlinth(p);
        const stoneTop = frame.topY(p.x, p.z, local.x, local.z, plan.plinthTop);
        if (depth > MESH_ALLOWANCE && stoneTop - p.y <= ON_A_TOP) {
          steppedOnto += 1;
          return;
        }
        if (depth > worstEdge.depth) worstEdge = { depth, at: approach.at };
      });
    }
  }
  say(worstEdge.depth <= MESH_ALLOWANCE, `${edgeMarches} marches square at the plinth's sides and back: deepest a body's edge got into its drawn stone below its top ${worstEdge.depth.toFixed(3)} m (${worstEdge.at}), allowance ${MESH_ALLOWANCE.toFixed(3)}`);
  note(`${steppedOnto} march step(s) went onto the plinth where the ground rises level with its top — a step, not a hole`);

  // From the portico — the central bay between the middle columns — at the
  // front wall either side of the door, head on at the doorway's two outside
  // corners, along the portico to its ends, and from inside the recess
  // sideways, into its back corners and straight at the door: her body never
  // gets into the masonry. (The recess is shallow — the door leaves stand
  // 0.79 m behind the cella's front — so the wings' corner caps and the
  // recess's back wall overlap behind each jamb, leaving 0.19 m: a jamb taken
  // out opens nothing she fits through. The recess's back wall taken out lets
  // her in by metres, and so does the front wall either side.)
  const band = library.doorBands()[0]!;
  let porticoWorst = { depth: -Infinity, at: '' };
  const bandCentre = toPlan(band.centreX, band.centreZ).clone();
  const columnLine = Math.min(...plan.columns.map((column) => column.z - column.radius));
  const bay = { x: 0, z: (plan.cellaFrontZ + columnLine) / 2 + PLAYER_RADIUS / 2 };
  const fromBay = (x: number, z: number, at: string): { from: { x: number; z: number }; to: { x: number; z: number }; at: string } => ({ from: bay, to: { x, z }, at });
  const fromRecess = (x: number, z: number, at: string): { from: { x: number; z: number }; to: { x: number; z: number }; at: string } => ({
    from: { x: 0, z: bandCentre.z },
    to: { x, z },
    at,
  });
  const porticoMarches = [
    ...[-1, 1].flatMap((side) => [
      fromBay(side * (plan.doorHalf + 1.5), plan.cellaFrontZ - 2, `the front wall ${side < 0 ? 'west' : 'east'} of the door`),
      fromBay(side * (plan.cellaHalfX - 1), plan.cellaFrontZ - 2, `the front wall's ${side < 0 ? 'west' : 'east'} end`),
      fromBay(side * (plan.cellaHalfX + 3), bay.z, `along the portico ${side < 0 ? 'west' : 'east'}`),
      // At the doorway's outside corner, from the bay: the columns stand too
      // close for a square-on 45-degree approach, so this is the steepest one
      // the portico allows.
      fromBay(side * plan.doorHalf, plan.cellaFrontZ, `the doorway's ${side < 0 ? 'west' : 'east'} corner`),
      fromRecess(side * (plan.doorHalf + 3), bandCentre.z, `sideways in the recess, ${side < 0 ? 'west' : 'east'}`),
      fromRecess(side * (plan.doorHalf + 3), plan.recessBackZ - 3, `into the recess's back ${side < 0 ? 'west' : 'east'} corner`),
    ]),
    fromRecess(0, plan.cellaBackZ, 'straight at the door'),
  ];
  for (const aim of porticoMarches) {
    for (const step of [0.05, PLAYER_LONGEST_STEP]) {
      const start = frame.foot(aim.from.x, aim.from.z);
      const target = frame.foot(aim.to.x, aim.to.z);
      march(physics, onGround(start.x, start.z), new Vector3(target.x, 0, target.z), step, 10, (p) => {
        const into = intoSolid(p);
        if (into.what === 'the cella' && into.depth > porticoWorst.depth) porticoWorst = { depth: into.depth, at: aim.at };
      });
    }
  }
  say(
    porticoWorst.depth <= MESH_ALLOWANCE,
    `${porticoMarches.length * 2} marches in the portico and the recess: deepest a body's edge got into the drawn masonry ${porticoWorst.depth.toFixed(3)} m (${porticoWorst.at}), allowance ${MESH_ALLOWANCE.toFixed(3)}`,
  );

  // A sprinter through the door stops on the door leaves, inside the band.
  const start = frame.foot(0, plan.stepFrontZ + 3);
  let crossed = false;
  const was = onGround(start.x, start.z);
  const p = march(physics, was.clone(), new Vector3(start.x - Math.sin(frame.yaw), 0, start.z - Math.cos(frame.yaw)), PLAYER_LONGEST_STEP, 14, (feet) => {
    if (bandCrossed(band, was.x, was.z, feet.x, feet.z)) crossed = true;
    was.copy(feet);
  });
  feetInPlan(p);
  say(crossed && local.z > plan.recessBackZ && local.z < plan.cellaFrontZ + 0.2, `a sprinter through the door crosses the band and stops at ${local.z.toFixed(2)} m along (door leaves' front ${plan.recessBackZ.toFixed(2)})`);
  note(`the building at (${frame.x.toFixed(1)}, ${frame.z.toFixed(1)}) leaning tan ${frame.leanTangent().toFixed(3)}; set ${library.baseSink.toFixed(3)} m along its up; skirt ${library.skirtDepth.toFixed(2)} m`);
}

console.log('\nSTEPS — up the steps across the whole front, feet on the stone:');
{
  const frame = library.frame;
  const plan = library.plan;
  const local = new Vector3();
  const columns = plan.columns.map((column) => column.x).sort((a, b) => a - b);
  // Every column's line, every gap's middle, the middle and either end she can
  // reach inside the plinth's edges: the ground falls away under one end of a
  // step on a sloping seed, and a column stops a climb at its foot.
  const reachEnd = plan.plinthHalfX - END_HALF * 2 - PLAYER_RADIUS;
  const across = [
    0,
    -reachEnd,
    reachEnd,
    ...columns,
    ...columns.slice(1).map((x, i) => (x + columns[i]!) / 2),
  ];
  /** The highest drawn top over a world column, asked the way the plates ask it: at each top's own height. */
  const stoneTop = (x: number, z: number): number | null => {
    let top: number | null = null;
    for (const [height, fromZ, toZ] of [
      [plan.plinthTop, plan.plinthBackZ, plan.stepBackZ],
      [plan.stepTop, plan.stepBackZ, plan.stepFrontZ],
    ] as const) {
      const y = frame.surfaceY(x, z, height, (lx, lz) => Math.abs(lx) <= plan.plinthHalfX && lz >= fromZ && lz <= toZ);
      if (y !== null && (top === null || height > top)) top = height;
    }
    return top;
  };
  /**
   * **The stone as drawn** under her feet, in the building's own metres: a ray
   * down her own vertical onto `library.exterior`, from a step's height over
   * her feet. The Library is bent onto the planet (Jim's 13 cm rule,
   * `geo/warp.ts`) and its stone drawn as straight chords between vertices up
   * to `SPHERE_WARP_MAX_SEGMENT` apart — up to `SPHERE_WARP_CHORD_TOLERANCE`
   * under the curve the plan's height names, by Jim's ruling (*"just an approx
   * curve is fine"*). The drawn top is what she stands on; the plan's only says
   * where to look. `null` where her middle is past a drawn edge the chords leave
   * inside the plan's — there is no stone under her there to sink into.
   */
  const drawnStone = scene.getObjectByName('library.exterior');
  const plumb = new Raycaster();
  const plumbFrom = new Vector3();
  const plumbLine = new Vector3();
  const feetLocal = new Vector3();
  const drawnTop = (p: Vector3): number | null => {
    if (!drawnStone) return null;
    frame.toLocal(p.x, p.y, p.z, feetLocal);
    frame.toWorld(feetLocal.x, feetLocal.y + BUILDING_STEP_UP + 0.1, feetLocal.z, plumbFrom);
    frame.toWorld(feetLocal.x, feetLocal.y, feetLocal.z, plumbLine).sub(plumbFrom).normalize();
    plumb.set(plumbFrom, plumbLine);
    const hit = plumb.intersectObject(drawnStone, true).find((h) => (h.object as Mesh).renderOrder >= 0 && h.object.visible);
    return hit ? frame.toLocal(hit.point.x, hit.point.y, hit.point.z, local).y : null;
  };
  let worst = { at: 0, deepest: 0 };
  let againstPlan = 0;
  let standing = 0;
  let over = 0;
  for (const x of across) {
    const start = frame.foot(x, plan.stepFrontZ + 2.5);
    const toward = new Vector3(start.x - Math.sin(frame.yaw), 0, start.z - Math.cos(frame.yaw));
    march(physics, onGround(start.x, start.z), toward, 0.05, 4.5, (p) => {
      const planTop = stoneTop(p.x, p.z);
      if (planTop === null) return;
      const top = drawnTop(p);
      if (top === null) return;
      over += 1;
      const feet = frame.toLocal(p.x, p.y, p.z, local).y;
      if (top - feet > worst.deepest) worst = { at: x, deepest: top - feet };
      againstPlan = Math.max(againstPlan, planTop - feet);
      if (Math.abs(top - feet) <= SKIN + 0.01) standing += 1;
    });
  }
  say(drawnStone !== undefined, 'the library\'s drawn stone was found in the scene (her feet are measured against it)');
  say(standing > over / 2, `CONTROL: on ${standing} of ${over} samples the drawn top the ray finds is within 1 cm of her feet, past the skin she rests on (the rest mid-step) — it finds the stone she stands on`);
  note(`against the plan's heights the same feet read at worst ${againstPlan.toFixed(3)} m under the curve — the drawn chords' sag (SPHERE_WARP_CHORD_TOLERANCE), not a sink`);
  say(over > 50, `${over} samples over the stone, ${across.length} climbs`);
  say(worst.deepest <= FEET_TOLERANCE, `her feet at worst ${worst.deepest.toFixed(3)} m into the stone (${worst.at.toFixed(2)} m across; step-up rule ${BUILDING_STEP_UP} m, base set ${library.baseSink.toFixed(3)} m)`);
}

console.log('\nDOORS — both ways, on the real building:');
{
  // The owl (#718) reads a frame's input and her child's run and jump flags
  // every frame she is inside: a probe that has none of them is a probe she
  // reads `undefined` off, so it carries the stillness it stands for.
  const probe = {
    position: new Vector3(0, 0, 0),
    previousPosition: new Vector3(0, 0, 0),
    riding: false,
    isRunning: false,
    isAirborne: false,
    verticalSpeed: 0,
    model: { height: 2.12 },
    topHeight: 2.12,
    teleportTo(x: number, y: number, z: number) {
      probe.position.set(x, y, z);
      probe.previousPosition.set(x, y, z);
    },
  };
  putMarcherAway();
  library.attachPlayer(probe as never);
  const context = { dt: 1 / 60, elapsed: 1, input: new InputSystem(), playerPosition: probe.position, frame: 1 } as unknown as FrameContext;
  const settle = (): void => {
    for (let i = 0; i < 70; i += 1) library.update(context);
  };
  say(library.requestEnterDoor(), '/library-door puts her outside the door');
  settle();
  say(spaceAt(probe.position.x, probe.position.z) === SPACE_GARDEN && !library.playerIsInside, `she stands in the park (${spaceAt(probe.position.x, probe.position.z)})`);
  const mat = library.doormat;
  say(Math.hypot(probe.position.x - mat.x, probe.position.z - mat.z) < 0.01, `on the plot's own doormat (${mat.x.toFixed(2)}, ${mat.z.toFixed(2)})`);
  const [front, exit] = library.doorBands() as [NonNullable<ReturnType<typeof library.doorBands>[0]>, NonNullable<ReturnType<typeof library.doorBands>[1]>];
  say(!bandCrossed(front, mat.x, mat.z, mat.x, mat.z), 'the doormat stands clear of the band that would send her in');
  say(library.interactZones().some((zone) => zone.id === 'library-entrance'), 'the entrance zone is offered from outside');
  // In through the front band, at a sprint stride.
  const frame = library.frame;
  const out = frame.foot(0, library.plan.cellaFrontZ + 0.4);
  const in1 = frame.foot(0, library.plan.cellaFrontZ + 0.4 - PLAYER_LONGEST_STEP);
  say(bandCrossed(front, out.x, out.z, in1.x, in1.z), 'a sprint stride across the front band fires it');
  probe.previousPosition.set(out.x, 0, out.z);
  probe.position.set(in1.x, 0, in1.z);
  library.update(context);
  settle();
  const arrivalOff = Math.hypot(probe.position.x - OX - LIBRARY_ARRIVAL.x, probe.position.z - OZ - LIBRARY_ARRIVAL.z);
  say(spaceAt(probe.position.x, probe.position.z) === SPACE_LIBRARY && library.playerIsInside, 'walking through the front door enters the reading room');
  say(arrivalOff < 0.01, `she arrives ${arrivalOff.toFixed(3)} m from the arrival (${LIBRARY_ARRIVAL.x}, ${LIBRARY_ARRIVAL.z})`);
  say(!bandCrossed(exit, probe.position.x, probe.position.z, probe.position.x, probe.position.z), 'the arrival stands clear of the band that would send her out');
  say(roomFor(physics, probe.position.x, probe.position.z, LIBRARY_FLOOR_Y), 'the arrival is clear floor');
  // Out through the exit band.
  probe.previousPosition.set(OX + LIBRARY_DOOR_X, 0, OZ + LIBRARY_HALF_Z - 1.2);
  probe.position.set(OX + LIBRARY_DOOR_X, 0, OZ + LIBRARY_HALF_Z - 1.2 + PLAYER_LONGEST_STEP);
  say(bandCrossed(exit, probe.previousPosition.x, probe.previousPosition.z, probe.position.x, probe.position.z), 'a sprint stride across the exit band fires it');
  library.update(context);
  settle();
  say(!library.playerIsInside && spaceAt(probe.position.x, probe.position.z) === SPACE_GARDEN, 'walking out through the exit leaves into the park');
  say(Math.hypot(probe.position.x - mat.x, probe.position.z - mat.z) < 0.01, 'onto the doormat');
  say(standsAt(physics, probe.position.x, probe.position.y, probe.position.z), `she lands on clear ground outside the door (y ${probe.position.y.toFixed(2)})`);
  // `/library` from inside too (a save written inside restores her there first).
  say(library.requestEnter(), '/library enters');
  settle();
  say(library.requestEnter({ x: -12, z: -3.9, facing: 90 }), '/library from inside still enters');
  settle();
  say(Math.abs(probe.position.x - OX + 12) < 0.01 && Math.abs(probe.position.z - OZ + 3.9) < 0.01, 'and stands her exactly where she was asked');
  library.adoptRestoredPlayer();
  say(library.playerIsInside, 'a player restored into the room is adopted as inside');

  console.log('\nFADE — a stack between the camera and her goes translucent:');
  const behind = { x: -9, z: -0.5 };
  const stack = library.stacks.find((candidate) => candidate.id === 'stack-3-2');
  probe.position.set(OX + behind.x, 0, OZ + behind.z);
  probe.previousPosition.copy(probe.position);
  camera.snapTo(probe.position);
  for (let i = 0; i < 60; i += 1) library.update(context);
  say(!!stack && stack.alpha < 0.5, `standing in the aisle behind stack-3-2, it fades to ${stack?.alpha.toFixed(2) ?? 'nothing'}`);
  probe.position.set(OX + 0.6, 0, OZ + 1.2);
  probe.previousPosition.copy(probe.position);
  camera.snapTo(probe.position);
  for (let i = 0; i < 90; i += 1) library.update(context);
  const faded = library.stacks.filter((candidate) => candidate.alpha < 0.999).map((candidate) => candidate.id);
  say(faded.length === 0, `CONTROL: in the open central aisle no stack fades (${faded.length === 0 ? 'none' : faded.join(', ')})`);
}

console.log('\nLAMPS — one on every bookcase, floor lamps standing about, and no dark floor between them:');
{
  const denLamps = library.denShell.lamps;
  say(denLamps.length === LIBRARY_DEN_PLAN.niches.length, `${denLamps.length} lamps on the den's ${LIBRARY_DEN_PLAN.niches.length} bookcases`);
  const solids = library.solids.filter(({ what }) => /^floor lamp \d+$/.test(what)).length;
  say(solids === LIBRARY_STANDING_LAMPS.length && solids >= 10, `${solids} floor lamps standing about, each solid (${LIBRARY_STANDING_LAMPS.length} laid out)`);
  const picture = shelfLightPicture(denLamps);
  // The lamps' light over the floor, at every metre she can stand on in the three rooms.
  let dimmest = { at: [0, 0], value: Infinity };
  let cells = 0;
  for (let x = Math.ceil(LIBRARY_DEN_INNER.west); x < LIBRARY_OLDER_INNER.east; x += 1) {
    for (let z = -Math.floor(LIBRARY_INNER_Z); z < LIBRARY_INNER_Z; z += 1) {
      const inRoom = Math.abs(x) < LIBRARY_INNER_X;
      if (!inRoom && !libraryDenContains(x, z) && !libraryOlderContains(x, z)) continue;
      cells += 1;
      const i = Math.floor((OX + x - picture.x0) / picture.texel);
      const j = Math.floor((OZ + z - picture.z0) / picture.texel);
      const value = mutating('lamps-out') ? 0 : DataUtils.fromHalfFloat(picture.data[(j * picture.wide + i) * 4]!);
      if (value < dimmest.value) dimmest = { at: [x, z], value };
    }
  }
  say(cells > 700 && dimmest.value >= 0.25, `the lamps' light at its dimmest, (${dimmest.at[0]}, ${dimmest.at[1]}), is ${dimmest.value.toFixed(2)} (0.25 wanted; ${cells} places in the three rooms)`);
}

console.log('\nLIGHT — warm, never black:');
{
  const lights = library.lighting.lights;
  if (process.env['LIBRARY_CHECK_DARK']) {
    for (const light of lights) if (light.name === 'library-fill' || light.name === 'library-key') light.intensity = 1e-4;
    note("TURNED the room's fill and key down to nothing on purpose — this run must go red");
  }
  const black = lights.filter((light) => light.intensity <= 0 || light.color.r + light.color.g + light.color.b < 0.01);
  say(black.length === 0, `no light is black or off: ${lights.length} lights, ${black.map((light) => light.name).join(', ') || 'none'} dark`);
  const pools = lights.filter((light) => light.type === 'PointLight').length;
  say(pools <= LIBRARY_LIGHT_BUDGET, `${pools} lamp pools (budget ${LIBRARY_LIGHT_BUDGET})`);
  const floor = library.roomRoot.getObjectByName('library.floor') as Mesh | undefined;
  const material = floor?.material as MeshToonMaterial | undefined;
  if (!floor || !material) {
    say(false, 'the floor mesh was not found — nothing measured');
  } else {
    const luminance = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    /** What the floor renders at (x, z) from the given lights alone: albedo x irradiance / pi (three.js's Lambert). */
    const lit = (x: number, z: number, rig: readonly Light[]): number =>
      luminance(material.color.clone().multiply(floorIrradiance(rig, x, z)).multiplyScalar(1 / Math.PI));
    const lift = luminance(material.emissive.clone().multiplyScalar(material.emissiveIntensity));
    const ink = luminance(new Color(PALETTE.ink));
    let darkest = { at: [0, 0], value: Infinity };
    let brightest = 0;
    for (let x = -LIBRARY_INNER_X; x <= LIBRARY_INNER_X; x += 1) {
      for (let z = -LIBRARY_INNER_Z; z <= LIBRARY_INNER_Z; z += 1) {
        const value = lit(x, z, lights);
        brightest = Math.max(brightest, value);
        if (value < darkest.value) darkest = { at: [x, z], value };
      }
    }
    // The floor's own lift is part of what renders, so it is counted — but a
    // lift past ink would pass a room with no lights at all, so it is asserted
    // to be under ink first: then the clause after it is a measure of the lights.
    say(
      lift < ink,
      `the floor's own lift alone renders ${lift.toFixed(4)}, under PALETTE.ink's ${ink.toFixed(4)} — so the next clause measures the room's lights, not its paint`,
    );
    say(
      darkest.value + lift > ink,
      `the darkest patch of floor, (${darkest.at[0]!.toFixed(1)}, ${darkest.at[1]!.toFixed(1)}), renders at ${(darkest.value + lift).toFixed(4)} linear ` +
        `(${darkest.value.toFixed(4)} from the room's lights, ${lift.toFixed(4)} its own lift), brighter than PALETTE.ink's ${ink.toFixed(4)}`,
    );
    say(
      brightest + lift > (darkest.value + lift) * 2,
      `the pools read as pools: brightest ${(brightest + lift).toFixed(4)}, ${((brightest + lift) / (darkest.value + lift)).toFixed(1)}x the darkest`,
    );
    // The secret den (#719), behind the west wall and out of every lamp's
    // reach: the fill and the key light it, and no PointLight is added for it
    // (the budget is spent). Its floor is the room floor's own material, so the
    // same albedo and lift are measured. Every whole metre a half-metre in from
    // its walls' inner faces.
    const den = LIBRARY_DEN_INNER;
    let denDarkest = { at: [0, 0], value: Infinity };
    let denCells = 0;
    for (let x = Math.ceil(den.west + 0.5); x <= Math.floor(-(LIBRARY_HALF_X + LIBRARY_WALL_HALF) - 0.5); x += 1) {
      for (let z = Math.ceil(den.north + 0.5); z <= Math.floor(den.south - 0.5); z += 1) {
        if (!libraryDenContains(x, z)) continue;
        denCells += 1;
        const value = lit(x, z, lights);
        if (value < denDarkest.value) denDarkest = { at: [x, z], value };
      }
    }
    say(
      denCells > 0 && denDarkest.value + lift > ink,
      `the darkest patch of the secret den's floor, (${denDarkest.at[0]!.toFixed(1)}, ${denDarkest.at[1]!.toFixed(1)}), renders at ${(denDarkest.value + lift).toFixed(4)} linear, ` +
        `brighter than PALETTE.ink's ${ink.toFixed(4)} (${denCells} den cells measured)`,
    );
    note(
      `the den's darkest cell (${denDarkest.at[0]!.toFixed(1)}, ${denDarkest.at[1]!.toFixed(1)}): ${denDarkest.value.toFixed(4)} from the room's lights + ${lift.toFixed(4)} lift, ` +
        `over ${denCells} cells x ${Math.ceil(den.west + 0.5)}..${Math.floor(-(LIBRARY_HALF_X + LIBRARY_WALL_HALF) - 0.5)}, z ${Math.ceil(den.north + 0.5)}..${Math.floor(den.south - 0.5)}; ` +
        `lit by the fill and the key, ${pools} pools in the room and none added for the den`,
    );
    const darkestOfAll = denDarkest.value < darkest.value ? denDarkest : darkest;
    const dark = [new HemisphereLight(PALETTE.ink, PALETTE.ink, 0.05)];
    const control = lit(darkestOfAll.at[0]!, darkestOfAll.at[1]!, dark) + lift;
    say(control < ink, `CONTROL: the same floor under a near-dark rig renders ${control.toFixed(4)}, below ink — the measure can fail`);
  }
}

console.log(`\nREADABLE — the ${BOOKS.length} readable books: within her reach, in their own slots of their own kind, inside their cases, each opening its own book:`);
{
  const heights = LIBRARY_READABLE_SLOTS.map((slot) => {
    const spec = LIBRARY_BOOKCASES.find((candidate) => candidate.id === slot.bookcase);
    return spec ? (libraryBookcaseSize(spec.kind).shelfTops[slot.shelf] ?? Infinity) : Infinity;
  });
  const highest = Math.max(...heights);
  say(
    LIBRARY_READABLE_SLOTS.length >= BOOKS.length && BOOKS.length > 0 && highest <= KID_REACH_HEIGHT,
    `${LIBRARY_READABLE_SLOTS.length} slots for ${BOOKS.length} books, the highest shelf ${highest.toFixed(3)} m, her reach ${KID_REACH_HEIGHT} m`,
  );
  // Slot i holds BOOKS[i] (the pairing is by index): every book's slot must be
  // of its own kind, so the picture books' slots come first, then the big
  // readers' — whichever list grows. Counted from BOOKS, never typed.
  const pictureSlots = LIBRARY_READABLE_SLOTS.filter((slot) => slot.kind === 'picture');
  const chapterSlots = LIBRARY_READABLE_SLOTS.filter((slot) => slot.kind === 'chapter');
  const firstChapterSlot = LIBRARY_READABLE_SLOTS.findIndex((slot) => slot.kind === 'chapter');
  const ordered = firstChapterSlot < 0 || LIBRARY_READABLE_SLOTS.slice(firstChapterSlot).every((slot) => slot.kind === 'chapter');
  const wrongKind = BOOKS.map((book, index) => ({ book, slot: LIBRARY_READABLE_SLOTS[index] })).filter(({ book, slot }) => slot?.kind !== book.kind);
  say(
    ordered && wrongKind.length === 0,
    `every one of the ${BOOKS.length} books stands on a slot of its own kind: ${pictureSlots.length} picture-book slots, then ${chapterSlots.length} in the older readers' room` +
      (wrongKind.length > 0 ? ` — wrong: ${wrongKind.map(({ book, slot }) => `${book.id} (${book.kind}) on ${slot ? `a ${slot.kind} slot` : 'no slot'}`).join(', ')}` : ''),
  );
  say(pictureSlots.length === PICTURE_BOOKS.length, `${pictureSlots.length} picture-book slots for the ${PICTURE_BOOKS.length} picture books`);
  // The six chapter books are all on the shelf (the books' join), so no big
  // readers' slot waits any more: one missing goes red here, never a WAIT.
  say(CHAPTER_BOOKS.length === chapterSlots.length, `${chapterSlots.length} big readers' slots for the ${CHAPTER_BOOKS.length} chapter books`);
  const shelves = libraryBookcaseSize('wall').shelfTops;
  say(shelves.some((top) => top > KID_REACH_HEIGHT), `CONTROL: the drawn case does have shelves out of her reach (${shelves.filter((top) => top > KID_REACH_HEIGHT).map((top) => top.toFixed(3)).join(', ')}), so the measure can say no`);

  // Which book the check expects in which slot: `shelfBooks.ts`'s pairing, by
  // index — read back here from the two lists, never from the pairing itself.
  // `shift-books` expects the next book along instead, which must go red,
  // naming the books.
  const shift = mutating('shift-books') ? 1 : 0;
  if (shift > 0) note('SHIFTED the pairing this check expects by one on purpose (slot i must hold BOOKS[i+1]) — this run must go red, naming the books');
  const expected = LIBRARY_READABLE_SLOTS.map((slot, i) => ({ slot, book: BOOKS[(i + shift) % BOOKS.length]! }));

  // Every `library.book.<id>` mesh in the room (an outline is `<…>.outline`).
  const named = new Map<string, Mesh[]>();
  library.roomRoot.traverse((object) => {
    const match = object instanceof Mesh ? /^library\.book\.([^.]+)$/.exec(object.name) : null;
    if (match) named.set(match[1]!, [...(named.get(match[1]!) ?? []), object as Mesh]);
  });
  const ids = BOOKS.map((book) => book.id);
  const meshCount = [...named.values()].reduce((sum, list) => sum + list.length, 0);
  const missing = ids.filter((id) => !named.has(id));
  const strays = [...named.keys()].filter((id) => !ids.includes(id));
  const twice = [...named.entries()].filter(([, list]) => list.length > 1).map(([id]) => id);
  say(
    meshCount === BOOKS.length && missing.length === 0 && strays.length === 0 && twice.length === 0,
    `${meshCount} library.book.* meshes for ${BOOKS.length} books — missing: ${missing.join(', ') || 'none'}; not a book: ${strays.join(', ') || 'none'}; drawn twice: ${twice.join(', ') || 'none'}`,
  );

  // Each in its slot: inside its case's drawn box, at its place along the
  // shelf, its base on its board, standing out past the
  // front no further than its own solid, big, in its cover's paint.
  const boxes = new Map(drawnBoxes().map((box) => [box.what, box]));
  const vertex = new Vector3();
  const at = new Vector3();
  let worstOut = { what: 'none', by: -Infinity };
  let placedOk = 0;
  for (const { slot, book } of expected) {
    const mesh = named.get(book.id)?.[0];
    const spec = LIBRARY_BOOKCASES.find((candidate) => candidate.id === slot.bookcase);
    const box = boxes.get(`bookcase ${slot.bookcase}`);
    const where = `slot ${slot.index + 1} (${slot.bookcase}, shelf ${slot.shelf}, ${slot.along} m along)`;
    if (!mesh || !spec || !box) {
      say(false, `${where} should hold '${book.id}', but there is ${!mesh ? 'no such book mesh' : 'no such case'}`);
      continue;
    }
    const size = libraryBookcaseSize(spec.kind);
    const shelfTop = size.shelfTops[slot.shelf] ?? Number.NaN;
    mesh.getWorldPosition(at);
    const lx = at.x - OX;
    const lz = at.z - OZ;
    const inside = outsideBox(box, lx, lz);
    const yaw = (box.facing * Math.PI) / 180;
    const along = (lx - box.x) * Math.cos(yaw) - (lz - box.z) * Math.sin(yaw);
    // Every drawn vertex of the book itself — never its ink outline, which is
    // a child and as far past the paper as the case's own ink is past its wood.
    mesh.updateWorldMatrix(true, false);
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    let base = Infinity;
    let top = -Infinity;
    let out = -Infinity;
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      base = Math.min(base, vertex.y - LIBRARY_FLOOR_Y); // flat-ok: heights over the reading room's own flat floor, off the sphere
      top = Math.max(top, vertex.y - LIBRARY_FLOOR_Y); // flat-ok: as above
      out = Math.max(out, outsideBox(box, vertex.x - OX, vertex.z - OZ));
    }
    if (out > worstOut.by) worstOut = { what: book.id, by: out };
    const colours = mesh.geometry.getAttribute('color') as BufferAttribute;
    const cover = new Color(PALETTE[book.cover]);
    const painted = Array.from({ length: colours.count }, (_, i) => new Color().fromBufferAttribute(colours, i)).some((colour) => Math.abs(colour.r - cover.r) + Math.abs(colour.g - cover.g) + Math.abs(colour.b - cover.b) < 1e-4);
    const solid = library.footprints.find((candidate) => candidate.what === shelfBookSolid(book.id));
    let bare = -Infinity;
    if (solid) {
      for (let i = 0; i < position.count; i += 1) {
        vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        const spot = { x: vertex.x - OX, z: vertex.z - OZ };
        if (outsideBox(box, spot.x, spot.z) > 1e-6) bare = Math.max(bare, -depthInSolid(solid, spot));
      }
    }
    const ok = inside < 0 && Math.abs(along - slot.along) < 0.005 && Math.abs(base + DISPLAY_STAND_BOARD - shelfTop) <= 0.02 && top < size.height && top - base > DISPLAY_BOOK_HEIGHT * 0.95 && bare <= 0.01 && solid !== undefined && painted;
    if (ok) {
      placedOk += 1;
      continue;
    }
    say(
      false,
      `${where} should hold '${book.id}': its mesh stands ${inside < 0 ? `${(-inside).toFixed(3)} m inside` : `${inside.toFixed(3)} m OUTSIDE`} ${slot.bookcase}'s drawn box, ` +
        `${along.toFixed(3)} m along it (the slot: ${slot.along}); its foot on its stand at ${(base + DISPLAY_STAND_BOARD).toFixed(3)} m (the shelf: ${shelfTop.toFixed(3)}), its top at ${top.toFixed(3)} m (the case's: ${size.height.toFixed(3)}); ` +
        `${solid ? `what stands past the case is ${bare.toFixed(3)} m past its own solid` : 'it has NO solid of its own'}; painted ${painted ? 'its cover' : 'NOT its cover'}`,
    );
  }
  say(
    placedOk === BOOKS.length,
    `${placedOk} of ${BOOKS.length} readable books stand in their own slots: backed onto their case, what stands out of it inside their own solid, ` +
      'at their slot\'s place along the shelf, their foot on its stand within 0.02 m of the board\'s height, under the case\'s top, in their cover\'s paint',
  );
  note(`the readable books are ${DISPLAY_BOOK_WIDTH} m wide and ${DISPLAY_BOOK_HEIGHT} m tall; the furthest any stands past its case's front: ${worstOut.by.toFixed(3)} m ('${worstOut.what}')`);
  say(COVER_SHEET_STAMP === coverStamp(), `the covers' pictures were painted from the books as they are now (${String(COVER_SHEET_STAMP)}; now ${coverStamp()}) — if not, run pnpm run sculpt:display-book`);

  // The Read zones, with a probe standing in the room the way DOORS stood one.
  const probe = {
    position: new Vector3(0, 0, 0),
    previousPosition: new Vector3(0, 0, 0),
    riding: false,
    model: { height: 2.12 },
    topHeight: 2.12,
    teleportTo(x: number, y: number, z: number) {
      probe.position.set(x, y, z);
      probe.previousPosition.set(x, y, z);
    },
  };
  library.attachPlayer(probe as never);
  const context = { dt: 1 / 60, elapsed: 1, playerPosition: probe.position, frame: 1 } as unknown as FrameContext;
  const settle = (): void => {
    for (let i = 0; i < 70; i += 1) library.update(context);
  };
  const bookZones = (): InteractZone[] => library.interactZones().filter((zone) => zone.id.startsWith(SHELF_BOOK_ZONE_PREFIX));
  library.requestEnter();
  settle();
  const zones = bookZones();
  const zoneIds = zones.map((zone) => zone.id);
  const wanted = ids.map((id) => shelfBookZoneId(id));
  say(
    library.playerIsInside && zones.length === BOOKS.length && wanted.every((id) => zoneIds.includes(id)),
    `inside, standing in the room: ${zones.length} Read zones for ${BOOKS.length} books, ${wanted.filter((id) => !zoneIds.includes(id)).length} book(s) without one`,
  );
  probe.riding = true;
  const whileRiding = bookZones().length;
  probe.riding = false;
  say(whileRiding === 0, `while she is riding (sat down), the room offers ${whileRiding} Read zones`);
  library.requestEnterDoor();
  settle();
  const outside = bookZones().length;
  say(!library.playerIsInside && outside === 0, `outside on the doormat: ${outside} Read zones (inside: ${library.playerIsInside})`);
  library.requestEnter();
  settle();

  // A book read to its end goes grey at once, and only that book; forgotten, it is bright again.
  {
    const has = (id: string, colour: Color): boolean => {
      const colours = named.get(id)![0]!.geometry.getAttribute('color') as BufferAttribute;
      const each = new Color();
      for (let i = 0; i < colours.count; i += 1) {
        each.fromBufferAttribute(colours, i);
        if (Math.abs(each.r - colour.r) + Math.abs(each.g - colour.g) + Math.abs(each.b - colour.b) < 1e-4) return true;
      }
      return false;
    };
    const isGrey = (book: (typeof BOOKS)[number]): boolean => has(book.id, readBookGrey(PALETTE[book.cover])) && !has(book.id, new Color(PALETTE[book.cover]));
    const before = BOOKS.filter(isGrey).map((book) => book.id);
    const one = BOOKS[1]!;
    if (!mutating('read-stays-bright')) markBookRead(one);
    library.update(context);
    const after = BOOKS.filter(isGrey).map((book) => book.id);
    say(before.length === 0 && after.join() === one.id, `reading '${one.title}' to its end turned grey: ${after.join(', ') || 'nothing'} (grey before: ${before.join(', ') || 'none'})`);
    delete (gameStore.get().collection as Record<string, CuteThing>)[bookCollectionId(one.id)];
    library.update(context);
    const left = BOOKS.filter(isGrey).map((book) => book.id);
    say(left.length === 0, `CONTROL: its bookmark taken out, it is bright again (still grey: ${left.join(', ') || 'none'})`);
  }

  // Each zone in its slot, read against the expected pairing.
  let zonesOk = 0;
  for (const { slot, book } of expected) {
    const zone = zones.find((candidate) => candidate.id === shelfBookZoneId(book.id));
    const mesh = named.get(book.id)?.[0];
    if (!zone || !mesh) {
      say(false, `slot ${slot.index + 1} (${slot.bookcase}): no Read zone, or no mesh, for '${book.id}'`);
      continue;
    }
    mesh.getWorldPosition(at);
    const standOff = Math.hypot(zone.standX - (OX + slot.stand.x), zone.standZ - (OZ + slot.stand.z));
    const offBook = Math.hypot(zone.x - at.x, zone.z - at.z);
    const ringed = zone.highlight?.object === mesh;
    if (standOff < 1e-9 && offBook < 1e-6 && ringed && zone.label === book.title) {
      zonesOk += 1;
      continue;
    }
    say(
      false,
      `'${zone.id}' should be stood at slot ${slot.index + 1}'s stand (${slot.stand.what}, (${slot.stand.x.toFixed(2)}, ${slot.stand.z.toFixed(2)})): it is ${standOff.toFixed(3)} m off it; ` +
        `it is ${offBook.toFixed(3)} m off its book; the rainbow ${ringed ? 'rings' : 'does NOT ring'} its book; labelled '${zone.label}'`,
    );
  }
  say(zonesOk === BOOKS.length, `${zonesOk} of ${BOOKS.length} Read zones stand her at their slot's stand, sit on their own book, ring it in the rainbow and carry its title`);

  // A stub opener: pressing every zone's primary action opens that zone's book.
  const opened: string[] = [];
  library.attachBookReader({
    open: (bookId) => {
      opened.push(bookId);
      return true;
    },
    isOpen: () => false,
  });
  const chips: string[] = [];
  for (const zone of zones) {
    const primary = zone.actions?.().find((action) => action.id === PRIMARY_ACTION);
    chips.push(primary?.label ?? '(no chip)');
    primary?.run();
  }
  const pressed = opened.map((bookId) => shelfBookZoneId(bookId));
  const wrong = zoneIds.filter((id, i) => pressed[i] !== id);
  say(
    pressed.length === zones.length && zones.length > 0 && wrong.length === 0,
    `a stub opener, pressed through all ${zones.length} zones' primary actions, recorded ${opened.length} opens — each the zone's own book (${wrong.length === 0 ? 'none wrong' : `wrong: ${wrong.join(', ')}`})`,
  );
  say(chips.length > 0 && chips.every((chip) => chip === LIBRARY_CHIPS.read), `every zone's chip says "${LIBRARY_CHIPS.read}" (${[...new Set(chips)].map((chip) => `"${chip}"`).join(', ')})`);
  library.attachBookReader(null);
  let threw = '';
  try {
    for (const zone of zones) zone.actions?.().find((action) => action.id === PRIMARY_ACTION)?.run();
  } catch (error) {
    threw = String(error);
  }
  say(threw === '', `with no reader attached (headless), pressing every chip is harmless${threw ? ` — it threw ${threw}` : ''}`);

  // A book in a stack fades with its stack; one on a wall case never does.
  const stacked = library.shelfBooks.find((placed) => library.stacks.some((stack) => stack.id === placed.slot.bookcase));
  const walled = library.shelfBooks.find((placed) => !library.stacks.some((stack) => stack.id === placed.slot.bookcase));
  const stack = stacked ? library.stacks.find((candidate) => candidate.id === stacked.slot.bookcase) : undefined;
  if (!stacked || !stack || !walled) {
    say(false, `the fade clause measures nothing: a readable book in a stack ${stacked ? 'found' : 'NOT found'}, one on a wall case ${walled ? 'found' : 'NOT found'}`);
  } else {
    const alphas = (placed: typeof stacked): number[] => {
      const out: number[] = [];
      placed.mesh.traverse((part) => {
        if (part instanceof Mesh) out.push((part.material as MeshToonMaterial).opacity);
      });
      return out;
    };
    // Behind it from the camera, which looks in from the south-east: on its
    // north side, a body's width clear of it, in the aisle FADE stands in.
    const behind = { x: stack.centre.x, z: stack.centre.z - stack.halfDepth - PLAYER_RADIUS - 0.5 };
    probe.teleportTo(OX + behind.x, 0, OZ + behind.z);
    camera.snapTo(probe.position);
    for (let i = 0; i < 60; i += 1) library.update(context);
    const faded = alphas(stacked);
    const solidStill = alphas(walled);
    say(
      stack.alpha < 0.5 && faded.length >= 1 && faded.every((alpha) => alpha < 0.5),
      `standing behind ${stack.id} at (${behind.x.toFixed(2)}, ${behind.z.toFixed(2)}), the stack fades to ${stack.alpha.toFixed(2)} and its readable book '${stacked.book.id}' with it (each part drawn: ${faded.map((alpha) => alpha.toFixed(2)).join(', ')})`,
    );
    say(
      solidStill.length >= 1 && solidStill.every((alpha) => alpha === 1),
      `CONTROL: '${walled.book.id}', on ${walled.slot.bookcase} (a wall case, which never fades), stays solid (${solidStill.map((alpha) => alpha.toFixed(2)).join(', ')})`,
    );
    // Back into the open central aisle, so every stack is solid again for what follows.
    probe.teleportTo(OX + 0.6, 0, OZ + 1.2);
    camera.snapTo(probe.position);
    for (let i = 0; i < 90; i += 1) library.update(context);
  }
  note(`READABLE: ${BOOKS.length} books (BOOKS.length), ${LIBRARY_READABLE_SLOTS.length} slots, ${zones.length} zones pressed through a stub opener; the pairing read from books.ts and layout.ts by index`);
}

console.log('\nPAINTED FACES — the owl, the dragon and the cat wear their faces the right way up:');
{
  // The three heads carry their faces in their own UVs, authored the planar
  // way (`library_build.py`, "Faces"), so they are painted through
  // `planarUvCanvasTexture`. Read each head's UVs against its texture's own
  // `flipY` and ask which canvas row a vertex samples: higher on the head must
  // be nearer the top of the canvas, and the eye row must land above the mouth
  // row (the owl's, above her beak — she has no painted mouth). Painted through
  // the other helper, every face would wear its mouth over its eyes and no
  // frame would say so: the Reptile House's snakes did (2 October 2026).
  // Freshly built handles, so this measures the assets, not where a room put them.
  const handles = {
    owl: createLibraryOwl(),
    dragon: createLibraryDragon(),
    nest: createLibraryDragonNest(),
    cat: createLibraryCat(),
    pile: createLibraryBookPile(),
  };
  const sets: Readonly<Record<LibraryFacedHead, Readonly<Record<string, Texture>>>> = {
    'owl-head': owlFaceTextures(),
    'dragon-head': dragonFaceTextures(),
    'cat-head': catFaceTextures(),
  };
  if (mutating('faces-upside-down')) {
    let flipped = 0;
    for (const set of Object.values(sets)) {
      for (const texture of Object.values(set)) {
        texture.flipY = !texture.flipY;
        flipped += 1;
      }
    }
    note(`FLIPPED all ${flipped} painted faces the other way up on purpose (what painting them through glbCanvasTexture does) — this run must go red`);
  }
  const owners: Readonly<Record<LibraryFacedHead, { readonly root: Object3D; readonly rows: { readonly eye: number; readonly mouth?: number } }>> = {
    'owl-head': { root: handles.owl.root, rows: LIBRARY_FACE_ROWS.owl },
    'dragon-head': { root: handles.dragon.root, rows: LIBRARY_FACE_ROWS.dragon },
    'cat-head': { root: handles.cat.root, rows: LIBRARY_FACE_ROWS.cat },
  };
  const point = new Vector3();
  /** Every vertex of a mesh (never its outline, which is a child), as heights in its handle's frame. */
  const heightsOf = (mesh: Mesh): number[] => {
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    const out: number[] = [];
    for (let i = 0; i < position.count; i += 1) out.push(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).y);
    return out;
  };
  for (const head of LIBRARY_FACED_HEADS) {
    const { root, rows: faceRows } = owners[head];
    root.updateMatrixWorld(true);
    const mesh = root.getObjectByName(head);
    if (!(mesh instanceof Mesh)) {
      say(false, `${head}: no such mesh under its creature — nothing measured`);
      continue;
    }
    const map = (mesh.material as MeshToonMaterial).map;
    const position = mesh.geometry.getAttribute('position') as BufferAttribute;
    const uv = mesh.geometry.getAttribute('uv') as BufferAttribute | undefined;
    if (!map || !uv) {
      say(false, `${head} wears no painted face (map ${!!map}, uv ${!!uv})`);
      continue;
    }
    const ys: number[] = [];
    const rows: number[] = [];
    let parked = 0;
    for (let i = 0; i < uv.count; i += 1) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      // The back faces, parked at library_build.py's (0.02, 0.02) — (0.02, 0.98)
      // once the exporter's 1 − v has been applied: plain fill, no face.
      if (u < 0.05 && v > 0.95) {
        parked += 1;
        continue;
      }
      ys.push(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).y);
      rows.push(map.flipY ? 1 - v : v);
    }
    if (ys.length < 30) {
      say(false, `${head}: only ${ys.length} front vertices carry the face (${parked} parked) — nothing to measure`);
      continue;
    }
    const fall = slope(ys, rows);
    const nearest = (target: number): number => rows.reduce((best, row, i) => (Math.abs(row - target) < Math.abs(rows[best]! - target) ? i : best), 0);
    const eyeY = ys[nearest(faceRows.eye)]!;
    const how = `${ys.length} front vertices (${parked} parked), the canvas row ${fall < 0 ? 'falls' : 'RISES'} ${Math.abs(fall).toFixed(2)}/m as the head rises (flipY ${map.flipY})`;
    if (faceRows.mouth === undefined) {
      const beak = root.getObjectByName('owl-beak');
      const beakTop = beak instanceof Mesh ? Math.max(...heightsOf(beak)) : Number.NaN;
      say(fall < 0 && eyeY > beakTop, `${head}: ${how}; the eye row lands at y ${eyeY.toFixed(3)}, over the beak's top at ${beakTop.toFixed(3)}`);
    } else {
      const mouthY = ys[nearest(faceRows.mouth)]!;
      say(fall < 0 && eyeY > mouthY, `${head}: ${how}; the eye row lands at y ${eyeY.toFixed(3)} and the mouth row at y ${mouthY.toFixed(3)}`);
    }
    const image = map.image as { readonly width: number; readonly height: number };
    const size = libraryFaceCanvasSize(head);
    note(`${head}: canvas ${image.width} x ${image.height} (asked ${size.width} x ${size.height}); slope ${fall.toFixed(3)}`);
  }
  const showing = new Set<Texture>();
  for (const handle of Object.values(handles)) {
    handle.root.traverse((object) => {
      if (object instanceof Mesh && (object.material as MeshToonMaterial).map) showing.add((object.material as MeshToonMaterial).map!);
    });
  }
  const painted = Object.entries(sets).map(([head, set]) => `${head.replace('-head', '')} ${Object.keys(set).length}`);
  const total = Object.values(sets).reduce((sum, set) => sum + Object.keys(set).length, 0);
  note(
    `textures: ${showing.size} face canvases showing under the five creature handles, ${total} painted in all (${painted.join(', ')}) — ` +
      "the creatures' share of ASSET_MANIFEST's informal under-40 budget",
  );
}

// ---------------------------------------------------------------------------
// WITH A REAL CHILD — a real Player, stepped the game's way, steered by the stick.
// ---------------------------------------------------------------------------

/** One frame of the real child: the game's 60 fps. */
const CHILD_DT = 1 / 60;

/** A thumb on the stick for one frame: called after `input.update()`, before anything reads the input. */
type Steer = (input: InputSystem) => void;

/**
 * **The real child — the harness every clause from here on drives** (plan
 * Step 6's recipe, which is `check-labels.mts`'s).
 *
 * The DOORS probe above is a position and two flags. From here on she is a
 * real `Player` in the real park — her own collision, ground sampler, walk
 * and face — attached the way `Game` attaches her (`world.attachPlayer`, which
 * also takes the probe's place in the Library). One {@link RealChild.step} is
 * the game's own order for everything a library clause reads, at 1/60 s:
 *
 *     input.update → (steer) → player.update → the glance's camera claim → camera.update → library.update → world.npcs.update
 *
 * `world.npcs.update` is in it so the library's children (#718, Step 8) walk
 * exactly as the game walks them.
 *
 * - `child.enter(at?)` — into the reading room through `Library.requestEnter`,
 *   the road `/library?at=x,z&facing=deg` takes; without `at`, at the arrival.
 *   Headless, the iris is instant, so she is there when it returns; the camera
 *   is snapped onto her the way the iris snaps it.
 * - `child.stand(x, z, facing?)` — stand her at a room-local spot (degrees, the
 *   layout's convention) without a change of space; for a clause already inside.
 * - `child.step(steer?)`, `child.run(seconds, steer?)` — frames.
 * - `child.towards(dx, dz, sprint?, amount?)` — a {@link Steer} that holds the
 *   stick the way a thumb would to walk her along world direction (dx, dz): the
 *   stick is camera-relative, so it is solved from the live camera's ground
 *   basis, and fed in through `input.setNavigationMove` (tap-to-move's road
 *   into the same stick). `amount` is how far the stick is pushed (1, full
 *   tilt; less walks her slower, as the stick does). Sprint is
 *   `setNavigationSprint`, released every frame a steer does not ask for it.
 * - `child.room()` — where she stands, room-local.
 * - `child.player`, `child.input`, `child.frames` — the real ones, for the
 *   rest (`input.pressVirtual('jump')`, `player.isRunning`, `player.riding`…).
 *
 * Parts 4 and 5 add their clauses below the harness's own, each track after
 * its own marker. Leave her as you found her: standing in the reading room,
 * not riding, with nothing of yours still running.
 */
interface RealChild {
  readonly player: Player;
  readonly input: InputSystem;
  /** Frames stepped so far. */
  readonly frames: number;
  step(steer?: Steer): void;
  run(seconds: number, steer?: Steer): void;
  enter(at?: { readonly x: number; readonly z: number; readonly facing?: number }): void;
  stand(x: number, z: number, facing?: number): void;
  towards(dx: number, dz: number, sprint?: boolean, amount?: number): Steer;
  room(): { readonly x: number; readonly z: number };
  /** Steps one more of `Game`'s systems after the crowd every frame from now on (her pets' parade, STORY). */
  also(system: { update(context: FrameContext): void }): void;
}

/**
 * **`Game`'s camera claim from the reading room** — the owl's glance at the book she recommends
 * (`bookGlance.ts`), applied exactly as `Game.tick` applies it: after the player and before the camera,
 * its claim set as the camera's focus override, or the override cleared. It is the one claimant in the
 * reading room, as it is in this check, so the camera every clause measures from here on is the camera
 * the game draws. `no-glance` takes it out (main before it); `glance-stays` keeps its last focus after it
 * lets go.
 */
const bookGlance = new BookGlance(library);
let glanceKept: Vector3 | null = null;
/**
 * **And story time's camera** (`storyCamera.ts`): the moment she sits on a story cushion, the camera comes
 * down over her shoulder. Applied as `Game.tick` applies it — after the glance, its claim folded into the same
 * one focus write. Built on the real child's own `Player` (below, once she exists). `no-story-camera` takes it
 * out (main before it); `story-camera-stays` keeps its last focus after it lets go; `story-camera-low`
 * overwrites its pose with an eye straight behind her at a child's height, the view through the child on
 * cushion 4 — the control on STORY CAMERA's occlusion instrument; `story-camera-waits` applies it only while
 * the owl reads (its trigger before 26 Oct 2026); `story-breath-off` and `story-breath-wild` take the
 * camera's breath away or make it ten times over (`IsoCamera.breath`, the camera's own test hook — the shot's
 * aim holds still and the park camera breathes it), from STORY CAMERA on.
 *
 * And the owl fades as she passes the lens (`owlLensFade.ts`), applied as `Game.tick` applies it — just for the
 * drawing — wherever this check reads her as drawn (STORY CAMERA's `owlWatch`); `owl-no-fade` takes it away.
 */
let storyCamera: StoryCamera | null = null;
let storyKept: Vector3 | null = null;
/** Whether story time's camera claimed the frame on the last step — THE DEN AT STORY TIME reads it. */
let storyClaimed = false;
const glanceFrame = (player: Player): void => {
  if (mutating('no-glance')) {
    camera.clearFocusOverride();
    return;
  }
  let claim: Readonly<Vector3> | null = bookGlance.apply(camera, player);
  if (mutating('glance-stays')) {
    if (claim) glanceKept = claim.clone();
    else claim = glanceKept;
  }
  if (storyCamera && !mutating('no-story-camera') && !(mutating('story-camera-waits') && library.storyPhase !== 'reading')) {
    let story: Readonly<Vector3> | null = storyCamera.apply(camera, player, CHILD_DT);
    if (mutating('story-camera-stays')) {
      if (story) storyKept = story.clone();
      else story = storyKept;
    }
    if (story && mutating('story-camera-low')) story = lowShot(player);
    storyClaimed = story !== null;
    if (story) claim = story;
  }
  if (claim) camera.setFocusOverride(claim);
  else camera.clearFocusOverride();
};
/**
 * `story-camera-low`'s pose: the eye two metres straight behind her, at 2.5 m — a child's height and a bit —
 * looking at the story chair. Snapped, so the measured frame is this one; the focus it claims is the chair.
 */
const lowShot = (player: Player): Vector3 => {
  const chair = new Vector3(OX + LIBRARY_STORY_CHAIR.at.x, LIBRARY_FLOOR_Y + 1.2, OZ + LIBRARY_STORY_CHAIR.at.z);
  const eye = new Vector3(player.position.x - Math.sin(player.facing) * 2, LIBRARY_FLOOR_Y + 2.5, player.position.z - Math.cos(player.facing) * 2);
  const { yawDegrees, pitchDegrees, distance } = shotAngles(eye, chair);
  camera.snapShotOverride(yawDegrees, pitchDegrees, distance);
  return chair;
};

const child: RealChild = (() => {
  const player = quietly(() => new Player(world.physics, camera, new Vector3(OX + LIBRARY_ARRIVAL.x, LIBRARY_FLOOR_Y, OZ + LIBRARY_ARRIVAL.z)));
  scene.add(player.group);
  quietly(() => world.attachPlayer(player));
  storyCamera = new StoryCamera(library, world.physics, camera, player);
  const input = new InputSystem();
  const context = { dt: CHILD_DT, elapsed: 0, input, playerPosition: player.position, cameraForward: camera.forward, frame: 0 };
  const extra: { update(frame: FrameContext): void }[] = [];
  let frames = 0;
  const step = (steer?: Steer): void => {
    // A marching body left in the room is nobody's: out before she moves.
    putMarcherAway();
    input.update();
    input.setNavigationSprint(false);
    steer?.(input);
    context.frame = frames;
    context.elapsed = frames * CHILD_DT;
    quietly(() => {
      player.update(context);
      glanceFrame(player);
      camera.update(context, player.position, player.velocity);
      library.update(context);
      world.npcs.update(context);
      for (const system of extra) system.update(context);
      // The world stepped last, as `Game.tick` steps it: every moving solid
      // (the owl, the secret shelf's leaf, the children) posed where it is drawn.
      world.physics.step(CHILD_DT);
    });
    frames += 1;
  };
  return {
    player,
    input,
    get frames() {
      return frames;
    },
    step,
    run(seconds, steer) {
      for (let i = 0; i < Math.round(seconds / CHILD_DT); i += 1) step(steer);
    },
    enter(at) {
      if (!quietly(() => library.requestEnter(at))) throw new Error('WITH A REAL CHILD: Library.requestEnter refused her (riding, or a change of space already running)');
      camera.snapTo(player.position);
    },
    stand(x, z, facing) {
      player.teleportTo(OX + x, LIBRARY_FLOOR_Y, OZ + z, facing === undefined ? undefined : (facing * Math.PI) / 180);
      camera.snapTo(player.position);
    },
    towards(dx, dz, sprint = false, amount = 1) {
      const length = Math.hypot(dx, dz);
      if (length === 0) throw new Error('WITH A REAL CHILD: towards() needs a direction');
      if (!(amount > 0 && amount <= 1)) throw new Error(`WITH A REAL CHILD: towards() wants a stick amount in (0, 1], not ${amount}`);
      const x = (dx / length) * amount;
      const z = (dz / length) * amount;
      return (held) => {
        const right = camera.right;
        const forward = camera.forward;
        held.setNavigationMove(x * right.x + z * right.z, x * forward.x + z * forward.z);
        held.setNavigationSprint(sprint);
      };
    },
    room() {
      return { x: player.position.x - OX, z: player.position.z - OZ };
    },
    also(system) {
      extra.push(system);
    },
  };
})();

// Story time (plan Step 9) calls itself forty seconds into a visit. The clauses before STORY measure
// the owl and the children at other things, over minutes of the room's time, so its clock is held
// until STORY — which asks for its story, and then lets the clock go and measures the call itself.
library.storyTime.holdClock(true);

console.log('\nWITH A REAL CHILD — a real Player, from the arrival, walks up the central aisle on the stick:');
{
  child.enter();
  const start = child.room();
  say(
    library.playerIsInside && Math.hypot(start.x - LIBRARY_ARRIVAL.x, start.z - LIBRARY_ARRIVAL.z) < 0.01,
    `the real child enters at the arrival: (${start.x.toFixed(2)}, ${start.z.toFixed(2)}), inside ${library.playerIsInside}`,
  );
  // `block-walk`: a wall across the aisle a metre ahead of her, the width of the
  // entrance hall — her way into the room is shut, so she cannot travel.
  const blocker = mutating('block-walk')
    ? blockSegment(OX + LIBRARY_ARRIVAL.x - 3, OZ + LIBRARY_ARRIVAL.z - 1, OX + LIBRARY_ARRIVAL.x + 3, OZ + LIBRARY_ARRIVAL.z - 1, 0.2, 'block-walk')
    : null;
  if (blocker) note(`BUILT a wall across the central aisle at z ${(LIBRARY_ARRIVAL.z - 1).toFixed(1)}, a metre ahead of the arrival, on purpose — this run must go red`);
  // Up the central aisle: the room's -Z, away from the door.
  const up = child.towards(0, -1);
  const seconds = 2;
  let pushed = 0;
  let offFloor = 0;
  const frames = Math.round(seconds / CHILD_DT);
  for (let i = 0; i < frames; i += 1) {
    child.step(up);
    if (child.input.moveAmount > 0.99) pushed += 1;
    offFloor = Math.max(offFloor, Math.abs(child.player.position.y - LIBRARY_FLOOR_Y)); // flat-ok: the reading room is its own flat space at (-600, -600), off the sphere; her height above its one floor
  }
  const end = child.room();
  const travelled = Math.hypot(end.x - start.x, end.z - start.z);
  say(
    pushed === frames && travelled >= 1.5 && offFloor <= SKIN + 0.02 && library.playerIsInside,
    `steered up the central aisle for ${seconds} s (the stick pushed on ${pushed} of ${frames} frames), she travelled ${travelled.toFixed(2)} m (at least 1.5) ` +
      `to (${end.x.toFixed(2)}, ${end.z.toFixed(2)}), her feet never more than ${offFloor.toFixed(3)} m off the floor (${(SKIN + 0.02).toFixed(2)} allowed: 0.02 over the skin her body rests at), still inside: ${library.playerIsInside}`,
  );
  if (blocker) unblock(blocker);
  note(`the real child: ${child.frames} frames stepped; camera forward (${camera.forward.x.toFixed(2)}, ${camera.forward.z.toFixed(2)}), right (${camera.right.x.toFixed(2)}, ${camera.right.z.toFixed(2)})`);
}

// ── Track A (#718: the readable shelves and the owl, plan Steps 5-6) adds its WITH A REAL CHILD clauses below this line. ──

/**
 * **OWL, CARD, RECOMMEND, SHUSH** (#718, plan Step 6) — the owl librarian at
 * her desk (`LibraryOwl.ts`), on the real child.
 *
 * Every threshold is the game's own: the owl's radius and height are read off
 * her registered solid, the shush's run and cooldown off `LibraryOwl.ts`, a
 * blink's length off `faceLife.ts`, the recommendation's order off
 * `recommendation.ts` and restated here as "the first unread in it". The label
 * manager is given a landscape-phone screen (`camera.resize`) so a bubble can
 * be measured and granted the way the game grants it; the stick's basis is the
 * camera's and does not change with its frame, so the SIT clause after this
 * walks exactly as before.
 *
 * Proved red by `LIBRARY_CHECK_REMOVE='the owl'` (her middle is reachable and
 * a body marches into her disc), `LIBRARY_CHECK_MUTATE=card-twice` (the check
 * hands her a second card through the non-idempotent `invitePet`), and by
 * hand: `Player.isRunning` without its speed (the walking CONTROL shushes) and
 * `LibraryOwl.glow` without its `isBookRead` reset (RECOMMEND: a read book
 * still glows).
 */
const owl = library.owl;
const owlSpot = LIBRARY_LIBRARIAN_SPOT;
/** The owl's Talk zone as the room offers it this frame, or undefined. */
const owlZone = (): InteractZone | undefined => library.interactZones().find((zone) => zone.id === OWL_ZONE_ID);
const owlOffer = (): readonly ZoneAction[] => owlZone()?.actions?.() ?? [];
/** How many library cards her inventory holds — the inventory is the one owner of "has she got the card" (`libraryCard.ts`). */
const cardsHeld = (): number => gameStore.get().inventory.filter((item) => item.id === LIBRARY_CARD.id).length;
/** Steps until the owl falls quiet, or `seconds` have passed, and hands back every line she said meanwhile. */
const untilQuiet = (seconds: number): Set<string> => {
  const said = new Set<string>();
  if (owl.lastSaid !== null && owl.speaking) said.add(owl.lastSaid);
  for (let i = 0; i < Math.round(seconds / CHILD_DT) && owl.speaking; i += 1) {
    child.step();
    if (owl.lastSaid !== null) said.add(owl.lastSaid);
  }
  return said;
};
/** The screen the label manager lays labels out on from here: a landscape phone. */
const SCREEN = { width: 1280, height: 720 } as const;
camera.resize(SCREEN.width, SCREEN.height);
const view = { camera: camera.camera, width: SCREEN.width, height: SCREEN.height };
/** What a sprint mid-card-script measured — CARD runs it (the script is only ever running then), SHUSH reports it. */
let midCard: { ran: boolean; shushed: number; wingLow: number; stayedOnScript: boolean; stillSpeaking: boolean; travelled: number } | null = null;

/**
 * **The owl as drawn, measured apart from her solid** — the radius her solid
 * must cover: a FRESH model (never the room's, never `LibraryOwl.radius`),
 * posed through every pose she holds standing at her desk — her head turned
 * anywhere in ±`HEAD_TURN_LIMIT` (21 turns), her breath at rest and at either
 * extreme of `BREATH_DEPTH` — and the largest plan reach of them
 * (`visibleReachXZ`). The instrument the OWL clause measures her solid, the
 * marches and the aisles against; reading her solid's own radius instead would
 * measure the collider against itself (the review of Step 6: a solid 20 % too
 * small passed every clause).
 */
const drawnOwlReach = ((): number => {
  const fresh = createLibraryOwl();
  let reach = 0;
  for (let i = 0; i <= 20; i += 1) {
    fresh.head.rotation.y = -HEAD_TURN_LIMIT + (2 * HEAD_TURN_LIMIT * i) / 20;
    for (const breath of [-BREATH_DEPTH, 0, BREATH_DEPTH]) {
      fresh.body.scale.set(1 + 0.6 * breath, 1 - breath, 1 + 0.6 * breath);
      reach = Math.max(reach, visibleReachXZ(fresh.root));
    }
  }
  return reach;
})();

/**
 * **The owl's drawn top at her tallest, measured apart** — a FRESH model's visible top with her breath at
 * rest and at either extreme of `BREATH_DEPTH` (her head rides her body, so a breath in lifts it): the
 * top every solid of hers must stand to, so a child stood on her head is never pierced by her ear tufts
 * as she breathes (NEVER INSIDE HER found that, with her solid's top at the rest pose's height).
 */
const drawnOwlTop = ((): number => {
  const fresh = createLibraryOwl();
  let top = 0;
  for (const breath of [-BREATH_DEPTH, 0, BREATH_DEPTH]) {
    fresh.body.scale.set(1 + 0.6 * breath, 1 - breath, 1 + 0.6 * breath);
    top = Math.max(top, visibleBounds(fresh.root).top);
  }
  return top;
})();

/** Every bearing (5° bins) where the drawn owl reaches past her solid, the furthest she reaches, and the bins a child can stand in. */
interface PastHerSolid {
  furthest: number;
  /** Frames measured — with a wing turned from rest; none means the gestures were never seen. */
  frames: number;
  readonly bins: Set<number>;
  readonly standable: Set<number>;
}
const pastHerSolid = (): PastHerSolid => ({ furthest: 0, frames: 0, bins: new Set(), standable: new Set() });
/**
 * **Her solid as the physics world has it** (#891): her moving capsule's one
 * collider — its radius, and its top over the floor (where it stands, its
 * half-height and its radius) — read off the collider, never `LibraryOwl.radius`.
 */
const owlCollider = (): { radius: number; top: number; x: number; z: number } | null => {
  const collider = library.solids.find((candidate) => candidate.what === 'the owl' && isMover(candidate.solid))?.solid;
  const capsule = collider && isMover(collider) && collider.body.isEnabled() ? collider.colliders[0] : undefined;
  if (!capsule) return null;
  const at = capsule.translation();
  // flat-ok: the reading room is its own flat space, off the sphere; her capsule stands along +Y
  return { radius: capsule.radius(), top: at.y + capsule.halfHeight() + capsule.radius() - LIBRARY_FLOOR_Y, x: at.x - OX, z: at.z - OZ };
};
const owlSolidRadius = owlCollider()?.radius ?? 0;
/**
 * **Where the live owl's drawn body reaches past her solid, and whether a
 * child could be standing there** — added into `into`, one frame. Every
 * visible point of her model, room-local, further from her spot than her
 * solid's radius + `RESOLVER_SLACK` is binned by its bearing from her; for
 * each new bin, a body of her size touching her solid along that bearing is
 * asked of the real world (`roomFor`: her solid aside). A bin a child can stand in is a
 * place where the drawn owl reaches into a child who is standing against her
 * — a wing through a child, the defect this exists to see. Measured on the
 * owl as the game poses her, whatever axis a gesture turns.
 */
const measurePastHerSolid = (radius: number, into: PastHerSolid): void => {
  into.frames += 1;
  visiblePoints(
    owl.handle.root,
    (point) => {
      const dx = point.x - owlSpot.x;
      const dz = point.z - owlSpot.z;
      const r = Math.hypot(dx, dz);
      if (r > into.furthest) into.furthest = r;
      if (r <= radius + RESOLVER_SLACK) return;
      const bin = Math.round((Math.atan2(dx, dz) * 180) / Math.PI / 5) * 5;
      if (into.bins.has(bin)) return;
      into.bins.add(bin);
      const toward = (bin * Math.PI) / 180;
      const x = owlSpot.x + Math.sin(toward) * (radius + PLAYER_RADIUS);
      const z = owlSpot.z + Math.cos(toward) * (radius + PLAYER_RADIUS);
      if (onPlate(x, z) && roomFor(physics, OX + x, OZ + z, LIBRARY_FLOOR_Y)) into.standable.add(bin);
    },
    library.roomRoot,
  );
};
/** The owl's wings at their widest — the card flap (CARD) and the shush wing (SHUSH) — measured live, asserted under SHUSH. */
const wingsWide = pastHerSolid();
/** Any wing of hers turned from rest — the frames worth measuring her at. */
const wingsOut = (): boolean =>
  Math.abs(owl.handle.wingL.rotation.x) + Math.abs(owl.handle.wingL.rotation.z) + Math.abs(owl.handle.wingR.rotation.x) + Math.abs(owl.handle.wingR.rotation.z) > 0.05;

/** A world point on the check's screen, through the game's own camera (CSS pixels, y down). */
const screenPoint = (world: Readonly<Vector3>): { x: number; y: number; ahead: boolean } => {
  camera.camera.updateMatrixWorld();
  const v = world.clone().project(camera.camera);
  return { x: ((v.x + 1) / 2) * SCREEN.width, y: ((1 - v.y) / 2) * SCREEN.height, ahead: v.z < 1 };
};
/**
 * **Where the owl's bubble is drawn on the screen, now**: its painted pill and tail (`contentBox`), the
 * sprite's corners laid out on the camera's own axes exactly as `LabelManager.measureSprite` lays them out
 * (and `owlBubbleBehindTheRoom` below), projected onto the check's screen — the rectangle anything behind it
 * is hidden by, since it is drawn over the scenery.
 */
const owlBubbleOnScreen = (): { x0: number; y0: number; x1: number; y1: number } => {
  const sprite = owl.bubble.sprite;
  const box = owl.bubble.contentBox;
  sprite.updateWorldMatrix(true, false);
  const e = sprite.matrixWorld.elements;
  const scaleX = Math.hypot(e[0]!, e[1]!, e[2]!);
  const scaleY = Math.hypot(e[4]!, e[5]!, e[6]!);
  const centre = new Vector3().setFromMatrixPosition(sprite.matrixWorld);
  camera.camera.updateMatrixWorld();
  const c = camera.camera.matrixWorld.elements;
  const right = new Vector3(c[0]!, c[1]!, c[2]!).normalize();
  const up = new Vector3(c[4]!, c[5]!, c[6]!).normalize();
  const rect = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const fx of [box.x0, box.x1]) {
    for (const fy of [box.y0, box.y1]) {
      const corner = centre
        .clone()
        .addScaledVector(right, (fx - sprite.center.x) * scaleX)
        .addScaledVector(up, (1 - fy - sprite.center.y) * scaleY);
      const at = screenPoint(corner);
      rect.x0 = Math.min(rect.x0, at.x);
      rect.y0 = Math.min(rect.y0, at.y);
      rect.x1 = Math.max(rect.x1, at.x);
      rect.y1 = Math.max(rect.y1, at.y);
    }
  }
  return rect;
};

console.log('\nOWL — the librarian at her desk: solid, and alive:');
{
  const player = child.player;
  const solid = owlCollider();
  say(
    !!solid && Math.hypot(solid.x - owlSpot.x, solid.z - owlSpot.z) < 1e-3 && Math.abs(solid.top - drawnOwlTop) <= 0.002,
    `'the owl' is a moving capsule standing at (${solid?.x.toFixed(3) ?? '?'}, ${solid?.z.toFixed(3) ?? '?'}) — her spot (${owlSpot.x}, ${owlSpot.z}): r ${solid?.radius.toFixed(3) ?? '?'}, ` +
      `top ${solid?.top.toFixed(3) ?? '?'} m against her drawn top at her tallest breath ${drawnOwlTop.toFixed(3)} m, measured apart (2 mm allowed; her rest pose's ${owl.handle.height.toFixed(3)})${solid ? '' : ' — NOT IN THE WORLD'}`,
  );
  const solidRadius = solid?.radius ?? 0;
  say(
    solidRadius >= drawnOwlReach - 0.002,
    `her solid covers her as drawn: r ${solidRadius.toFixed(3)} against her drawn plan reach ${drawnOwlReach.toFixed(3)} m, measured apart on a fresh model ` +
      `across every pose she holds at her desk (head anywhere in ±${HEAD_TURN_LIMIT} rad, breath ±${BREATH_DEPTH}; 2 mm allowed)`,
  );
  say(drawnOwlReach > 0.5 && drawnOwlReach < 0.9, `her drawn reach is a round owl's: ${drawnOwlReach.toFixed(3)} m (0.5..0.9 wanted; the Artist's body alone is ±0.40, her head and glasses reach further)`);
  say(!libraryKeepOuts().some((spot) => spot.what === owlSpot.what), `${owlSpot.what} is no longer a keep-out (${libraryKeepOuts().length} keep-outs, none of them hers)`);
  // She is one of the people (#891: her capsule is in their group), so this
  // fill counts people in the way — the marching body put away first.
  putMarcherAway();
  const seen = fill(physics, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z, PLAYER_RADIUS, true);
  say(!reachedAt(seen, OX + owlSpot.x, OZ + owlSpot.z), `the fill does not reach her middle at (${owlSpot.x}, ${owlSpot.z}) — she is solid (${seen.reached.size} cells reached from the arrival)`);
  // Marched at her from sixteen bearings, as MARCHED marches at every box: a body's edge never gets into her drawn disc.
  let marches = 0;
  let skipped = 0;
  let deepest = -Infinity;
  const reach = drawnOwlReach + 2.2;
  for (let b = 0; b < 16; b += 1) {
    const angle = (b / 16) * Math.PI * 2;
    const start = new Vector3(OX + owlSpot.x + Math.cos(angle) * reach, 0, OZ + owlSpot.z + Math.sin(angle) * reach);
    if (!onPlate(start.x - OX, start.z - OZ) || !startsOnFloor(physics, start.x, start.z)) {
      skipped += 1;
      continue;
    }
    for (const step of [0.05, PLAYER_LONGEST_STEP]) {
      marches += 1;
      const end = march(physics, start, new Vector3(OX + owlSpot.x, 0, OZ + owlSpot.z), step, reach + 1);
      deepest = Math.max(deepest, PLAYER_RADIUS - (Math.hypot(end.x - OX - owlSpot.x, end.z - OZ - owlSpot.z) - drawnOwlReach));
    }
  }
  say(
    marches >= 16 && deepest <= RESOLVER_SLACK,
    `${marches} marches at her from ${16 - skipped} bearings (${skipped} starts skipped: off the plate or inside a solid — the desk stands in front of her): ` +
      `the deepest a body's edge got into her drawn disc (r ${drawnOwlReach.toFixed(3)}, measured apart) is ${deepest.toFixed(3)} m (allowance ${RESOLVER_SLACK})`,
  );
  let nearestAisle = { id: '', clearance: Infinity };
  for (const aisle of LIBRARY_AISLES) {
    for (let i = 0; i + 1 < aisle.points.length; i += 1) {
      const clearance = segmentDistance(aisle.points[i]!, aisle.points[i + 1]!, owlSpot) - drawnOwlReach - PLAYER_RADIUS;
      if (clearance < nearestAisle.clearance) nearestAisle = { id: aisle.id, clearance };
    }
  }
  say(nearestAisle.clearance >= 0, `AISLES above swept every aisle with her in the world; the nearest, '${nearestAisle.id}', passes ${nearestAisle.clearance.toFixed(3)} m clear of her drawn disc (r ${drawnOwlReach.toFixed(3)}) at a player's radius`);

  // Out of the door and back in to the desk's front: a visit — which is when she is invited over.
  if (!quietly(() => library.requestEnterDoor())) throw new Error('OWL: /library-door refused her (riding, or a change of space already running)');
  camera.snapTo(player.position);
  child.run(0.2);
  if (library.playerIsInside) throw new Error('OWL: she is still inside after /library-door, so nothing below would be a fresh visit');
  child.enter({ x: LIBRARY_DESK_STAND.x, z: LIBRARY_DESK_STAND.z, facing: LIBRARY_DESK_STAND.facing });
  child.step();
  say(
    owl.speaking && owl.lastSaid === LIBRARY_LINES.owl.welcome && cardsHeld() === 0,
    `coming in without her card (${cardsHeld()} held), the owl invites her over: "${owl.lastSaid ?? ''}" (wanted "${LIBRARY_LINES.owl.welcome}")`,
  );

  // Blink: quiet at the desk for 15 s, her face changes (she blinks) and is never held changed longer than a blink.
  untilQuiet(6);
  const resting = owl.handle.headMaterial.map;
  const restingFace = owl.handle.face;
  let changes = 0;
  let run = 0;
  let longest = 0;
  let spoke = false;
  for (let i = 0; i < Math.round(15 / CHILD_DT); i += 1) {
    child.step();
    spoke ||= owl.speaking;
    if (owl.handle.headMaterial.map !== resting) {
      if (run === 0) changes += 1;
      run += 1;
      longest = Math.max(longest, run);
    } else {
      run = 0;
    }
  }
  const blinkFrames = Math.ceil(BLINK_DURATION * 60) + 2;
  say(
    !spoke && restingFace === 'neutral' && changes >= 1 && longest <= blinkFrames,
    `quiet at the desk for 15 s (resting face '${restingFace}'; spoke meanwhile: ${spoke}), her face changed ${changes} time(s) — she blinks — ` +
      `and was never held changed longer than ${longest} frame(s) (a blink: at most ${blinkFrames}, from BLINK_DURATION ${BLINK_DURATION} s)`,
  );

  // Head-turn: 3 m to either side of her for 2 s each. The direction her face
  // points is measured off the head's own +Z axis in the world, never assumed
  // from a sign; the sign is then reported as found.
  const look = (side: number): { rot: number; dot: number; clear: boolean } => {
    const at = { x: owlSpot.x + side * 3, z: owlSpot.z };
    const clear = roomFor(physics, OX + at.x, OZ + at.z, LIBRARY_FLOOR_Y);
    child.stand(at.x, at.z, side > 0 ? 270 : 90);
    child.run(2);
    const dir = owl.handle.head.getWorldDirection(new Vector3());
    dir.y = 0;
    dir.normalize();
    const toward = new Vector3(player.position.x - (OX + owlSpot.x), 0, player.position.z - (OZ + owlSpot.z)).normalize();
    return { rot: owl.handle.head.rotation.y, dot: dir.dot(toward), clear };
  };
  const left = look(1);
  const right = look(-1);
  const canTurnTo = ((Math.PI / 2 - HEAD_TURN_LIMIT) * 180) / Math.PI;
  say(
    left.clear && right.clear && Math.abs(left.rot) > 0.4 && Math.abs(right.rot) > 0.4 && Math.sign(left.rot) !== Math.sign(right.rot),
    `stood 3 m to either side of her for 2 s each (both spots clear floor: ${left.clear && right.clear}), her head turns: rotation.y ${left.rot.toFixed(3)} with the child at +X, ` +
      `${right.rot.toFixed(3)} at −X — opposite signs, each beyond 0.4 rad (the turn is clamped at ±${HEAD_TURN_LIMIT})`,
  );
  say(
    left.dot >= 0.8 && right.dot >= 0.8,
    `and it turns TOWARD her, measured off the head's own axis: within ${((Math.acos(Math.min(1, Math.min(left.dot, right.dot))) * 180) / Math.PI).toFixed(0)}° of the child on both sides ` +
      `(cos ≥ 0.8 wanted; a head that turns at most ${HEAD_TURN_LIMIT} rad to a child 90° round can get within ${canTurnTo.toFixed(0)}°)`,
  );
  // CONTROL: beyond her look range, straight ahead.
  const far = { x: owlSpot.x - (OWL_LOOK_RANGE + 3), z: owlSpot.z + 2 };
  const farClear = roomFor(physics, OX + far.x, OZ + far.z, LIBRARY_FLOOR_Y);
  child.stand(far.x, far.z, 90);
  child.run(2);
  say(farClear && Math.abs(owl.handle.head.rotation.y) < 0.05, `CONTROL: stood ${Math.hypot(far.x - owlSpot.x, far.z - owlSpot.z).toFixed(1)} m away (clear: ${farClear}; her look range ${OWL_LOOK_RANGE}), her head comes back to straight ahead: ${owl.handle.head.rotation.y.toFixed(3)} rad`);
  note(`OWL: solid r ${owl.radius.toFixed(3)}, drawn ${drawnOwlReach.toFixed(3)}, top ${owl.handle.height.toFixed(3)}; blink changes ${changes}, longest ${longest} frame(s); head ${left.rot.toFixed(2)} / ${right.rot.toFixed(2)}; ${child.frames} frames stepped so far`);
}

console.log('\nCARD — her library card, on the first press at the desk:');
{
  const player = child.player;
  child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
  child.run(0.3);
  say(!hasLibraryCard(gameStore.get()) && cardsHeld() === 0, `on a fresh store she has no library card (${cardsHeld()} held; hasLibraryCard ${hasLibraryCard(gameStore.get())})`);
  const zone = owlZone();
  const offer = owlOffer();
  const reach = zone ? Math.hypot(player.position.x - zone.standX, player.position.z - zone.standZ) : Infinity;
  say(
    !!zone && offer.length === 1 && offer[0]?.id === PRIMARY_ACTION && offer[0].label === LIBRARY_CHIPS.getCard && reach <= standRadiusOf(zone),
    `at the desk's front (${reach.toFixed(2)} m from her zone's stand, reach ${zone ? standRadiusOf(zone) : '?'}) the owl offers '${offer[0]?.label ?? 'nothing'}' (wanted '${LIBRARY_CHIPS.getCard}'), verb '${zone?.verb ?? '?'}'`,
  );
  const shushesBefore = owl.shushes;
  offer[0]?.run();
  const atOnce = hasLibraryCard(gameStore.get());
  if (mutating('card-twice')) {
    gameStore.invitePet(LIBRARY_CARD);
    gameStore.petArrived();
    note('GAVE her a second card through the non-idempotent invitePet on purpose — this run must go red');
  }
  say(atOnce && cardsHeld() === 1, `pressing it gives her the card at once (${atOnce}): ${cardsHeld()} '${LIBRARY_CARD.id}' in her inventory (exactly one wanted)`);
  say(owl.midScript && owl.lastSaid === LIBRARY_LINES.owl.card[0], `and starts her script: "${owl.lastSaid ?? ''}" (wanted "${LIBRARY_LINES.owl.card[0]}")`);
  // A second press mid-ceremony — an E press or a tap commits the zone's primary action whether or
  // not its chip is drawn (Selection.handleInteractPress) — does nothing: the script goes on.
  const pressedAgain = owlOffer()[0];
  pressedAgain?.run();
  say(
    !!pressedAgain && owl.midScript && owl.lastSaid === LIBRARY_LINES.owl.card[0] && owl.recommendedBookId === null && cardsHeld() === 1,
    `pressed again mid-ceremony ('${pressedAgain?.label ?? 'nothing offered'}'), she carries on: still "${owl.lastSaid ?? ''}" (mid-script ${owl.midScript}), ` +
      `nothing recommended (${owl.recommendedBookId ?? 'none'}), ${cardsHeld()} card`,
  );

  // Mid-script, a sprint — measured here, where the script is running; reported under SHUSH.
  child.run(0.4);
  const from = child.room();
  let ran = false;
  let wingLow = 0;
  let stayedOnScript = true;
  for (let i = 0; i < Math.round(1.2 / CHILD_DT); i += 1) {
    child.step(child.towards(-1, 0, true));
    ran ||= player.isRunning;
    wingLow = Math.min(wingLow, owl.handle.wingL.rotation.x);
    stayedOnScript &&= owl.lastSaid !== null && (LIBRARY_LINES.owl.card as readonly string[]).includes(owl.lastSaid);
  }
  const to = child.room();
  midCard = { ran, shushed: owl.shushes - shushesBefore, wingLow, stayedOnScript, stillSpeaking: owl.midScript, travelled: Math.hypot(to.x - from.x, to.z - from.z) };

  // Back to the desk for the rest of the ceremony: every line in turn, and the flap on the hand-over.
  child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
  const said = new Set<string>(owl.lastSaid === null ? [] : [owl.lastSaid]);
  let flapLow = 0;
  /** The card's sparkles on the hand-over line, frame by frame: how many were drawn on the screen, and how many of those behind her bubble. */
  const sparkles = { frames: 0, seen: 0, underBubble: 0, first: '' };
  const handOver = LIBRARY_LINES.owl.card[LIBRARY_LINES.owl.cardCheerAt];
  for (let i = 0; i < Math.round(20 / CHILD_DT) && owl.speaking; i += 1) {
    child.step();
    if (owl.lastSaid !== null) said.add(owl.lastSaid);
    flapLow = Math.min(flapLow, owl.handle.wingR.rotation.x);
    if (wingsOut()) measurePastHerSolid(owlSolidRadius, wingsWide);
    if (owl.lastSaid !== handOver) continue;
    const live = owl.cardSparkles.sprites.filter((sprite) => sprite.visible);
    if (live.length === 0) continue;
    sparkles.frames += 1;
    const bubble = owlBubbleOnScreen();
    for (const sprite of live) {
      const at = screenPoint(sprite.getWorldPosition(new Vector3()));
      if (!at.ahead || at.x < 0 || at.x > SCREEN.width || at.y < 0 || at.y > SCREEN.height) continue;
      sparkles.seen += 1;
      if (at.x >= bubble.x0 && at.x <= bubble.x1 && at.y >= bubble.y0 && at.y <= bubble.y1) {
        sparkles.underBubble += 1;
        if (!sparkles.first) sparkles.first = `a sparkle at (${at.x.toFixed(0)}, ${at.y.toFixed(0)}) px inside her bubble's (${bubble.x0.toFixed(0)}, ${bubble.y0.toFixed(0)})–(${bubble.x1.toFixed(0)}, ${bubble.y1.toFixed(0)})`;
      }
    }
  }
  const lines = LIBRARY_LINES.owl.card;
  say(
    lines.every((line) => said.has(line)) && !owl.speaking,
    `her ${lines.length} card lines were said in turn and the bubble went away: ${[...said].map((line) => `"${line}"`).join(', ')}`,
  );
  say(flapLow <= -0.3, `on the hand-over line (#${LIBRARY_LINES.owl.cardCheerAt + 1}) she flapped the wing that holds her book forward, over her desk: rotation.x down to ${flapLow.toFixed(2)}`);
  say(
    sparkles.frames > 0 && sparkles.seen > 0 && sparkles.underBubble === 0,
    `the card's sparkles can be seen (browser QA round 1: "the card sparkles hardly show"): on ${sparkles.frames} frames of the hand-over line, ${sparkles.seen} sparkle-frames drawn on the ` +
      `${SCREEN.width}×${SCREEN.height} screen from the desk's front, ${sparkles.underBubble} of them behind her bubble, which is drawn over the scenery${sparkles.first ? ` — e.g. ${sparkles.first}` : ''}` +
      `${sparkles.frames === 0 ? ' — NO SPARKLE WAS EVER LIVE: this asserts nothing' : ''}`,
  );
  const again = owlOffer();
  say(
    again.length === 1 && again[0]?.label === LIBRARY_CHIPS.hello && cardsHeld() === 1,
    `with the card she offers '${again[0]?.label ?? 'nothing'}' (wanted '${LIBRARY_CHIPS.hello}'), and the count is still ${cardsHeld()}`,
  );
  note(`CARD: ${cardsHeld()} card(s); ${said.size} distinct line(s) said; flap ${flapLow.toFixed(2)}; ${child.frames} frames stepped so far`);
}

/** A screen the check measures the glance on, in CSS pixels. */
interface CheckScreen {
  readonly width: number;
  readonly height: number;
  readonly what: string;
}
/** The landscape screen the owl's clauses lay labels out on ({@link SCREEN}), named for the reports. */
const LAPTOP: CheckScreen = { ...SCREEN, what: 'landscape' };
/** A phone held upright — the device Eleri mostly plays on (GAME_DESIGN.md's HIGHLIGHT rule) — the glance's other screen. */
const PHONE: CheckScreen = { width: 390, height: 844, what: 'a phone held upright' };
/** A world point on `screen`, through the game's own camera as it stands (CSS pixels, y down). */
const pointOn = (at: Readonly<Vector3>, screen: CheckScreen): { x: number; y: number; on: boolean } => {
  camera.camera.updateMatrixWorld();
  const v = at.clone().project(camera.camera);
  const x = ((v.x + 1) / 2) * screen.width;
  const y = ((1 - v.y) / 2) * screen.height;
  return { x, y, on: v.z < 1 && x >= 0 && x <= screen.width && y >= 0 && y <= screen.height };
};
/** Everything of the room and its children a sparkle can be hidden behind, this frame: drawn, opaque, not the owl (a stack fades as she passes behind it). */
const roomOccluders = (): Mesh[] => {
  const opaque = (material: Material): boolean => material.visible && material.depthWrite && (!material.transparent || material.opacity >= 0.999);
  const drawnNode = (node: Object3D): boolean => {
    for (let at: Object3D | null = node; at; at = at.parent) if (!at.visible) return false;
    return true;
  };
  const meshes: Mesh[] = [];
  for (const root of [library.roomRoot, library.kidsRoot]) {
    root.traverse((node) => {
      if (!(node instanceof Mesh) || !drawnNode(node)) return;
      for (let at: Object3D | null = node; at; at = at.parent) if (at === owl.handle.root) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      if (materials.some(opaque)) meshes.push(node);
    });
  }
  return meshes;
};

/**
 * **The smallest a sparkle of the glow may be drawn and still count as found** — GAME_DESIGN.md's TEXT RULE
 * minimum, one UI unit: the smallest thing the game ever asks a six-year-old to read, so the least it may
 * ask her to spot. In CSS pixels; `style.css`'s `clamp(20px, 0.62vw + 0.55vh + 8px, 38px)` sits on its
 * floor on both screens measured here (390×844: 15.1 px by the formula; 1280×720: 19.9 px), so this is
 * `FALLBACK_UNIT_PX`, the floor itself. **Deliberately not the glance's own number** (`GLANCE_DRAW_BACK`,
 * how far it draws back): a check that reads its threshold from the code under test cannot fail on it —
 * review of #735: with `GLANCE_DRAW_BACK = 0.4` the old clause stayed green while a phone drew the *Cat
 * Bus* book's glow at zoom 0.46, a sparkle 10.5 px across.
 */
const GLOW_MIN_PX = FALLBACK_UNIT_PX;

/**
 * **What the child at the desk sees while the owl recommends a book** — from her press of "Say hello!"
 * (already made) until the owl falls quiet, and on until the camera is hers again (2 s at most), with the
 * owl's glance at the book (`bookGlance.ts`) applied as `Game` applies it ({@link glanceFrame}).
 *
 * On every frame of the naming line ("Try “…” next!"): whether the owl's bubble can be drawn — its anchor
 * in shot, the bubble's own gate (`SpeechBubble.updateScreenSize`) — so the title can be read. On every
 * frame of the glow line ("It is glowing on its shelf!"): whether a sparkle of the book's glow — its
 * beacon's or its twinkles' — stands in the open over the top of the book's own case, on the screen and in
 * clear view of the camera (a ray from the eye reaching it past every opaque mesh of the room and its
 * children, taken that frame), and whether one drawn at least {@link GLOW_MIN_PX} across does (a sparkle's
 * drawn width: its own world scale, laid along the camera's screen right and projected); on the frames the
 * glance holds everything (`GlanceShot.whole`), whether the owl's bubble's anchor is in shot and the child
 * is on the screen, feet and head; on the frames it looks at the book itself, whether the case's top over
 * the book is drawn in the middle half of the screen. After the last line: how many frames until the
 * glance has let go, the zoom she had is back, and the camera orbits her again — within 0.25 m of the point
 * it orbited her at on the last frame before the glance took it (she stands still throughout, so that is
 * where its follow puts it — measured, not re-derived).
 */
interface RecommendWatch {
  readonly lines: Set<string>;
  readonly caseId: string;
  readonly caseTop: number;
  glowFrames: number;
  seenFrames: number;
  seenSprites: number;
  hidden: number;
  lowest: number;
  /** Frames of the naming line, and of them the frames the owl's bubble's anchor was in shot (her words can be drawn). */
  nameFrames: number;
  nameBubbleFrames: number;
  /** Glow-line frames a sparkle of the glow at least {@link GLOW_MIN_PX} across was seen. */
  bigFrames: number;
  /** The smallest, over the glow-line frames the glow was seen, of the widest sparkle seen that frame (px). */
  glowPx: number;
  /** Glow-line frames the glance looked at the book itself and the owl's bubble's anchor was still in shot. */
  bookBubbleFrames: number;
  /** Glow-line frames the glance held everything — her, the owl and the book — and of them, the frames she and the owl's bubble's anchor were in shot. */
  wholeFrames: number;
  /**
   * Glow-line frames the glance looked at the book itself; of them, the frames the camera had arrived — its
   * focus within {@link ARRIVED} of the shot's, across the floor (it slides there in the line's first moments,
   * now that the glance opens on the glow line) — and of those, the frames the case's top over the book was
   * drawn in the middle half of the screen.
   */
  bookFrames: number;
  arrivedFrames: number;
  centredFrames: number;
  bubbleFrames: number;
  childFrames: number;
  glanceFrames: number;
  /** The glance's shot on the glow line's last frame. */
  shot: GlanceShot | null;
  /** Where the beacon's base was on the screen on the glow line's last frame. */
  beaconAt: { x: number; y: number; on: boolean } | null;
  zoomBefore: number;
  /** Where the camera orbited her on the last frame before the glance took it (null: it never did). */
  followedAt: Vector3 | null;
  /** Frames from the owl falling quiet until the camera is home (−1: not within 2 s). */
  homeAfter: number;
  /** How far the camera's focus was from {@link followedAt}, and its zoom, when the watch ended. */
  homeOff: number;
  zoomAfter: number;
}
/** How near the camera's focus must be to a book-itself shot's, across the floor, to have arrived at it (metres). */
const ARRIVED = 1;
/** How far off a book, across the floor, a sparkle of its glow can be: a puff's ±0.3 m in x and z, corner to corner, and a hair. */
const OVER_BOOK = 0.3 * Math.SQRT2 + 0.02;
const watchRecommendation = (book: LibraryBook, screen: CheckScreen): RecommendWatch => {
  const placed = library.shelfBooks.find((candidate) => candidate.book.id === book.id);
  const spec = placed ? LIBRARY_BOOKCASES.find((candidate) => candidate.id === placed.slot.bookcase) : undefined;
  const watch: RecommendWatch = {
    lines: new Set<string>(),
    caseId: placed?.slot.bookcase ?? '?',
    caseTop: spec ? libraryBookcaseSize(spec.kind).height : Number.NaN,
    glowFrames: 0,
    seenFrames: 0,
    seenSprites: 0,
    hidden: 0,
    lowest: Infinity,
    nameFrames: 0,
    nameBubbleFrames: 0,
    bigFrames: 0,
    glowPx: Infinity,
    bookBubbleFrames: 0,
    wholeFrames: 0,
    bookFrames: 0,
    arrivedFrames: 0,
    centredFrames: 0,
    bubbleFrames: 0,
    childFrames: 0,
    glanceFrames: 0,
    shot: null,
    beaconAt: null,
    zoomBefore: camera.targetZoom,
    followedAt: null,
    homeAfter: -1,
    homeOff: Number.NaN,
    zoomAfter: Number.NaN,
  };
  const ray = new Raycaster();
  const eye = new Vector3();
  const player = child.player;
  const followed = new Vector3();
  let glanced = false;
  /** The case's top over the book, world: where the beacon rises from. */
  const caseTopAt = placed ? placed.mesh.getWorldPosition(new Vector3()).setY(LIBRARY_FLOOR_Y + watch.caseTop) : null;
  /** How wide a sprite is drawn, in pixels: its world scale laid along the camera's screen right, through the camera as it is. */
  const drawnPx = (sprite: Object3D, at: Readonly<Vector3>): number => {
    const half = camera.screenRightAxis.clone().multiplyScalar(sprite.getWorldScale(new Vector3()).x / 2);
    const a = pointOn(at.clone().sub(half), screen);
    const b = pointOn(at.clone().add(half), screen);
    return Math.hypot(b.x - a.x, b.y - a.y); // flat-ok: two points on the screen, CSS pixels — not heights in the world
  };
  const naming = LIBRARY_LINES.owl.recommend(book.title);
  for (let i = 0; i < Math.round(20 / CHILD_DT) && owl.speaking; i += 1) {
    if (!glanced) followed.copy(camera.focusPoint);
    child.step();
    if (owl.lastSaid !== null) watch.lines.add(owl.lastSaid);
    if (bookGlance.active) {
      watch.glanceFrames += 1;
      if (!glanced) watch.followedAt = followed.clone();
      glanced = true;
    }
    if (owl.speaking && owl.lastSaid === naming) {
      watch.nameFrames += 1;
      if (camera.isOnScreen(owl.bubble.worldAnchor())) watch.nameBubbleFrames += 1;
    }
    if (!owl.speaking || owl.lastSaid !== LIBRARY_LINES.owl.recommendGlow) continue;
    watch.glowFrames += 1;
    watch.shot = bookGlance.shot;
    if (caseTopAt) watch.beaconAt = pointOn(caseTopAt, screen);
    if (bookGlance.shot?.whole) {
      watch.wholeFrames += 1;
      const feet = pointOn(player.position, screen);
      const head = pointOn(player.position.clone().setY(player.position.y + player.topHeight), screen);
      if (feet.on && head.on) watch.childFrames += 1;
      if (camera.isOnScreen(owl.bubble.worldAnchor())) watch.bubbleFrames += 1;
    } else if (bookGlance.shot) {
      watch.bookFrames += 1;
      if (camera.isOnScreen(owl.bubble.worldAnchor())) watch.bookBubbleFrames += 1;
      const focus = camera.focusPoint;
      const target = bookGlance.shot.focus;
      if (Math.hypot(focus.x - target.x, focus.z - target.z) <= ARRIVED) {
        watch.arrivedFrames += 1;
        const at = watch.beaconAt;
        if (at && Math.abs(at.x - screen.width / 2) <= screen.width / 4 && Math.abs(at.y - screen.height / 2) <= screen.height / 4) watch.centredFrames += 1;
      }
    }
    camera.camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.camera.matrixWorld);
    const meshes = roomOccluders();
    const overBook = placed ? placed.mesh.getWorldPosition(new Vector3()) : null;
    let seenNow = false;
    let widest = 0;
    for (const sprite of [...owl.beacon.sprites, ...owl.twinkles.sprites]) {
      if (!sprite.visible) continue;
      const at = sprite.getWorldPosition(new Vector3());
      const up = at.y - LIBRARY_FLOOR_Y; // flat-ok: a height over the reading room's own flat floor
      // Over this book: a puff lands within ±0.3 m of it in x and z (`SpritePuffs.puff`), so a sparkle still
      // rising off another book's case is not this one's.
      if (!overBook || Math.hypot(at.x - overBook.x, at.z - overBook.z) > OVER_BOOK) continue;
      if (!pointOn(at, screen).on || up < watch.caseTop) continue;
      watch.lowest = Math.min(watch.lowest, up);
      const towards = at.clone().sub(eye);
      const distance = towards.length();
      ray.set(eye, towards.normalize());
      ray.far = distance - 0.05;
      if (ray.intersectObjects(meshes, false).length > 0) {
        watch.hidden += 1;
        continue;
      }
      watch.seenSprites += 1;
      seenNow = true;
      widest = Math.max(widest, drawnPx(sprite, at));
    }
    if (seenNow) {
      watch.seenFrames += 1;
      watch.glowPx = Math.min(watch.glowPx, widest);
      if (widest >= GLOW_MIN_PX) watch.bigFrames += 1;
    }
  }
  const homeOff = (): number => (watch.followedAt ? camera.focusPoint.distanceTo(watch.followedAt) : Number.NaN);
  for (let i = 0; i < Math.round(2 / CHILD_DT); i += 1) {
    if (!bookGlance.active && Math.abs(camera.zoom - watch.zoomBefore) < 0.01 && camera.targetZoom === watch.zoomBefore && (!watch.followedAt || homeOff() < 0.25)) {
      watch.homeAfter = i;
      break;
    }
    child.step();
  }
  watch.homeOff = homeOff();
  watch.zoomAfter = camera.zoom;
  return watch;
};
/** One book's watch, in a report's words. */
const watchSays = (book: LibraryBook, watch: RecommendWatch): string =>
  `'${book.id}' on '${watch.caseId}' (${watch.caseTop.toFixed(2)} m): seen on ${watch.seenFrames} of ${watch.glowFrames} frames of the glow line ` +
  `(${watch.seenSprites} sparkle-frames; ${watch.hidden} hidden by the room; the lowest at ${Number.isFinite(watch.lowest) ? watch.lowest.toFixed(2) : '—'} m)` +
  `${watch.beaconAt ? `, its case's top drawn at (${Math.round(watch.beaconAt.x)}, ${Math.round(watch.beaconAt.y)})${watch.beaconAt.on ? '' : ' OFF THE SCREEN'}` : ''}; ` +
  `the glance on ${watch.glanceFrames} frames${watch.shot ? `, zoom ${watch.shot.zoom.toFixed(2)}${watch.shot.whole ? ', everything in shot' : `, the book itself (everything did not fit), arrived on ${watch.arrivedFrames} of its ${watch.bookFrames} frames and its case's top in the middle half of the screen on ${watch.centredFrames} of those, the owl's bubble in shot on ${watch.bookBubbleFrames}`}` : ', NO SHOT'}; ` +
  `a sparkle ${GLOW_MIN_PX} px across or more seen on ${watch.bigFrames} (the widest seen ${Number.isFinite(watch.glowPx) ? watch.glowPx.toFixed(1) : '—'} px at its narrowest); ` +
  `the naming line's bubble in shot on ${watch.nameBubbleFrames} of its ${watch.nameFrames} frames`;

console.log("\nRECOMMEND — 'Say hello!' names the first unread book of the owl's order, and it glows until it is read:");
{
  /** The rule, restated: the first book in RECOMMENDATION_ORDER she has not read. */
  const firstUnread = (): LibraryBook | undefined => RECOMMENDATION_ORDER.find((book) => !isBookRead(gameStore.get(), book.id));
  const first = firstUnread();
  if (!first) throw new Error('RECOMMEND: every book is already read on this store, so there is nothing to recommend and nothing to measure');
  const onceId = recommendFor(gameStore.get())?.id;
  const twiceId = recommendFor(gameStore.get())?.id;
  const emissiveOf = (id: string): number => (library.shelfBooks.find((placed) => placed.book.id === id)?.material.emissiveIntensity ?? Number.NaN) - BOOK_REST_GLOW;
  const chipFor = (id: string): string | undefined =>
    library
      .interactZones()
      .find((zone) => zone.id === shelfBookZoneId(id))
      ?.actions?.()[0]?.label;
  const glowing = (): string[] => library.shelfBooks.filter((placed) => placed.material.emissiveIntensity - BOOK_REST_GLOW > 0.2).map((placed) => placed.book.id);
  say(glowing().length === 0 && owl.recommendedBookId === null, `before the press no book glows (${glowing().length} over 0.2) and nothing is recommended`);
  // She presses at the desk's front, standing still, listening — where the glance is measured from.
  child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
  child.run(0.3);
  owlOffer()[0]?.run();
  let lit = -1;
  for (let i = 0; i < 60; i += 1) {
    child.step();
    if (emissiveOf(first.id) > 0.2) {
      lit = i + 1;
      break;
    }
  }
  const others = library.shelfBooks.filter((placed) => placed.book.id !== first.id);
  const dark = others.filter((placed) => placed.material.emissiveIntensity === BOOK_REST_GLOW).length;
  say(lit > 0, `within 1 s of the press '${first.id}' glows: emissive ${emissiveOf(first.id).toFixed(3)} after ${lit} frame(s) (over 0.2 wanted; recommended: '${owl.recommendedBookId ?? 'none'}')`);
  say(dark === others.length && others.length === BOOKS.length - 1, `the other ${others.length} read exactly 0 (${dark} do; BOOKS.length − 1 = ${BOOKS.length - 1} wanted)`);
  const otherId = others[0]?.book.id ?? '';
  say(
    chipFor(first.id) === LIBRARY_CHIPS.readGlowing && chipFor(otherId) === LIBRARY_CHIPS.read,
    `its Read chip says '${chipFor(first.id) ?? 'nothing'}' (wanted '${LIBRARY_CHIPS.readGlowing}'); another book's ('${otherId}') says '${chipFor(otherId) ?? 'nothing'}' ('${LIBRARY_CHIPS.read}')`,
  );
  // Found from the desk (browser QA round 1: from here the glowing book was a pale sliver 5 px wide among
  // the spines; 23 Oct: from here most books' beacons were off the screen). While she names the book and
  // says it is glowing, the owl's glance draws the camera back until the child, the owl and the book are
  // all in shot: on the glow line's frames a sparkle of its glow must stand in the open over the top of
  // the book's own case, on the screen and in clear view of the camera — the shot the game draws, the
  // glance applied as `Game` applies it. FOUND FROM THE DESK, below, asks the same of every book.
  const watched = watchRecommendation(first, LAPTOP);
  const said = watched.lines;
  say(
    said.has(LIBRARY_LINES.owl.recommend(first.title)) && said.has(LIBRARY_LINES.owl.recommendGlow) && !owl.speaking,
    `she said "${LIBRARY_LINES.owl.recommend(first.title)}" — the first unread title in RECOMMENDATION_ORDER — and "${LIBRARY_LINES.owl.recommendGlow}" (${said.size} lines, then quiet)`,
  );
  say(
    watched.glowFrames > 0 && watched.seenFrames >= watched.glowFrames * 0.8,
    `found from the desk (browser QA round 1: from here the glowing book was a sliver among the spines): while she says it is glowing, the camera shows it — ` +
      `${watchSays(first, watched)}, on the ${LAPTOP.width}×${LAPTOP.height} screen — 80% of the line wanted` +
      `${watched.glowFrames === 0 ? ' — THE GLOW LINE WAS NEVER SAID: this asserts nothing' : ''}`,
  );
  say(
    watched.bubbleFrames === watched.wholeFrames && watched.childFrames === watched.wholeFrames,
    `and while it holds everything, she and the owl are in the picture: on the ${watched.wholeFrames} of the glow line's ${watched.glowFrames} frames the glance held everything, ` +
      `the child was on the screen, feet and head, on ${watched.childFrames}, and the owl's bubble's anchor in shot (so her words can be drawn) on ${watched.bubbleFrames} — every one wanted`,
  );
  say(
    watched.bookFrames === 0 || (watched.arrivedFrames > 0 && watched.centredFrames === watched.arrivedFrames),
    `and when it looks at the book itself, the book is in the middle once the camera is there: its case's top drawn in the middle half of the screen on ${watched.centredFrames} ` +
      `of the ${watched.arrivedFrames} frames the camera had arrived (its focus within ${ARRIVED} m of the shot's), of the ${watched.bookFrames} it looked at the book — every one wanted`,
  );
  if (watched.wholeFrames === 0) note("RECOMMEND: the owl's first pick was shown book itself on every frame of the glow line, so 'she and the owl are in the picture' asserted nothing here");
  if (watched.bookFrames === 0) note("RECOMMEND: the owl's first pick was shown with everything in shot on every frame of the glow line, so 'the book is in the middle' asserted nothing here; FOUND FROM THE DESK asks it of the books that are shown book first");
  say(
    watched.glowFrames > 0 && watched.bigFrames >= watched.glowFrames * 0.8,
    `and it never draws back so far the glow is lost: a sparkle of it at least ${GLOW_MIN_PX} px across (the TEXT RULE's minimum, the smallest thing she is asked to read) ` +
      `seen on ${watched.bigFrames} of the glow line's ${watched.glowFrames} frames, the widest seen ${Number.isFinite(watched.glowPx) ? watched.glowPx.toFixed(1) : '—'} px at its narrowest — 80% wanted`,
  );
  say(
    watched.nameFrames > 0 && watched.nameBubbleFrames === watched.nameFrames,
    `and she names the book where it can be read: on ${watched.nameBubbleFrames} of the ${watched.nameFrames} frames of "${LIBRARY_LINES.owl.recommend(first.title)}" ` +
      `the owl's bubble's anchor was in shot (so her bubble can be drawn) — every one wanted`,
  );
  say(
    watched.followedAt !== null && watched.homeAfter >= 0 && watched.homeAfter <= Math.round(1.5 / CHILD_DT),
    `and the camera comes home: ${watched.homeAfter >= 0 ? `${watched.homeAfter} frames` : 'NOT within 2 s'} after her last line the glance has let go, ` +
      `the zoom is back at the ${watched.zoomBefore.toFixed(2)} she had (${watched.zoomAfter.toFixed(3)}) and the camera orbits her again (${watched.homeOff.toFixed(3)} m off the point it orbited her at before the glance; 0.25 wanted, within 1.5 s)`,
  );
  // A step hands the camera straight back. Pressed again (the same book, unread), the glance takes the
  // camera as she names it; a nudge of the stick mid-glance and it is hers on that frame, the zoom she had
  // given back, and it does not come back for the rest of the recommendation though she stands still again.
  {
    child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
    child.run(0.3);
    const zoomHad = camera.targetZoom;
    owlOffer()[0]?.run();
    let waited = 0;
    while (!bookGlance.active && owl.speaking && waited < Math.round(12 / CHILD_DT)) {
      child.step();
      waited += 1;
    }
    const took = bookGlance.active;
    child.run(0.6);
    const zoomIn = camera.targetZoom;
    const nudge = child.towards(1, 0, false, 0.4);
    let releasedAfter = -1;
    for (let i = 0; i < 6; i += 1) {
      child.step(nudge);
      if (!bookGlance.active) {
        releasedAfter = i + 1;
        break;
      }
    }
    const zoomBack = camera.targetZoom;
    let cameBack = 0;
    for (let i = 0; i < Math.round(12 / CHILD_DT) && owl.speaking; i += 1) {
      child.step();
      if (bookGlance.active) cameBack += 1;
    }
    say(
      took && releasedAfter === 1 && zoomBack === zoomHad && cameBack === 0,
      `a step hands the camera straight back: pressed again, the glance took the camera after ${waited} frames (${took}; zoom ${zoomIn.toFixed(2)}, she had ${zoomHad.toFixed(2)}); ` +
        `a nudge of the stick and it let go ${releasedAfter >= 0 ? `on frame ${releasedAfter}` : 'NOT within 6 frames'} (1 wanted: she is no longer standing still — a drift of ${GLANCE_MOVE_CANCEL} m off where she stood counts too), ` +
        `the zoom target back at ${zoomBack.toFixed(2)}, and it took the camera again on ${cameBack} frames of the rest of her recommendation (0 wanted)`,
    );
    child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
    child.run(1.5);
  }
  // Read to the end: the glow goes on the next frames, the recommendation clears, the chip is plain again.
  markBookRead(first);
  child.step();
  child.step();
  const stillLit = library.shelfBooks.filter((placed) => placed.material.emissiveIntensity !== BOOK_REST_GLOW).map((placed) => placed.book.id);
  say(
    isBookRead(gameStore.get(), first.id) && stillLit.length === 0 && owl.recommendedBookId === null && chipFor(first.id) === LIBRARY_CHIPS.read,
    `read to the end (markBookRead) and two frames on, every book reads 0 (${stillLit.length === 0 ? 'none lit' : `still lit: ${stillLit.join(', ')}`}), ` +
      `the recommendation is cleared ('${owl.recommendedBookId ?? 'none'}') and its chip says '${chipFor(first.id) ?? 'nothing'}' again`,
  );
  const next = firstUnread();
  owlOffer()[0]?.run();
  const saidNext = untilQuiet(20);
  say(
    !!next && next.id !== first.id && saidNext.has(LIBRARY_LINES.owl.recommend(next.title)),
    `the next press names a different title: "${next ? LIBRARY_LINES.owl.recommend(next.title) : '?'}" (said: ${next ? saidNext.has(LIBRARY_LINES.owl.recommend(next.title)) : false}; before: '${first.id}', now: '${next?.id ?? 'none'}')`,
  );
  say(onceId === first.id && twiceId === first.id, `recommendFor, asked twice on the same state, answered '${onceId ?? 'none'}' and '${twiceId ?? 'none'}' (the rule's own '${first.id}')`);
  note(`RECOMMEND: the order ${RECOMMENDATION_ORDER.map((book) => book.id).join(' → ')}; '${first.id}' was marked read on this run's store; '${next?.id ?? 'none'}' glows now`);
}

console.log('\nSHUSH — a sprint through the room gets a "Shhh!", and nothing else:');
{
  const player = child.player;
  // The cooldown from the mid-card shush and the owl's last script run out first.
  child.run(SHUSH_COOLDOWN_SECONDS + 0.5);
  untilQuiet(10);
  const startAt = { x: 0, z: 4 };
  const startClear = roomFor(physics, OX + startAt.x, OZ + startAt.z, LIBRARY_FLOOR_Y);
  child.stand(startAt.x, startAt.z, 270);
  const before = owl.shushes;
  let runningFrames = 0;
  let rode = false;
  let granted = false;
  let firedAt = -1;
  const frames = Math.round(3 / CHILD_DT);
  for (let i = 0; i < frames; i += 1) {
    child.step(child.towards(-1, 0, true));
    world.labels.resolve(view, CHILD_DT);
    if (player.isRunning) runningFrames += 1;
    rode ||= player.riding;
    granted ||= owl.bubble.sprite.visible;
    if (firedAt < 0 && owl.shushes > before) firedAt = i + 1;
    if (wingsOut()) measurePastHerSolid(owlSolidRadius, wingsWide);
  }
  const end = child.room();
  const travelled = Math.hypot(end.x - startAt.x, end.z - startAt.z);
  say(startClear && runningFrames > 0, `from (${startAt.x}, ${startAt.z}) (clear floor: ${startClear}) she sprinted west for 3 s and got up to a run: isRunning on ${runningFrames} of ${frames} frames (none would measure nothing)`);
  say(
    owl.shushes === before + 1 && owl.lastSaid === LIBRARY_LINES.owl.shush,
    `the owl shushed once (${owl.shushes - before}), on frame ${firedAt} (a run of ${SHUSH_RUN_SECONDS} s wanted first): "${owl.lastSaid ?? ''}"`,
  );
  say(!rode && travelled >= 5 && library.playerIsInside, `and nothing else: never taken (riding ${rode}), she travelled ${travelled.toFixed(2)} m (at least 5) and is still in the room (${library.playerIsInside})`);
  say(granted, `her bubble was drawn: the label manager granted its sprite a frame (visible on some frame: ${granted})`);

  // CONTROL: after the cooldown, 3 s of walking the same way never shushes.
  child.run(SHUSH_COOLDOWN_SECONDS + 0.2);
  child.stand(startAt.x, startAt.z, 270);
  const beforeWalk = owl.shushes;
  let walkedRunning = false;
  for (let i = 0; i < frames; i += 1) {
    child.step(child.towards(-1, 0, false));
    walkedRunning ||= player.isRunning;
  }
  const walked = Math.hypot(child.room().x - startAt.x, child.room().z - startAt.z);
  say(
    owl.shushes === beforeWalk && !walkedRunning && walked >= 3,
    `CONTROL: 3 s of walking the same way, no sprint, never shushes (${owl.shushes - beforeWalk}; isRunning ever true: ${walkedRunning}); she walked ${walked.toFixed(2)} m (at least 3)`,
  );

  // A jump shushes.
  child.run(0.5);
  const beforeJump = owl.shushes;
  let tookOff = false;
  child.input.pressVirtual('jump');
  for (let i = 0; i < 30; i += 1) {
    child.step();
    tookOff ||= player.isAirborne;
  }
  say(tookOff && owl.shushes === beforeJump + 1 && owl.lastSaid === LIBRARY_LINES.owl.shush, `a jump (took off: ${tookOff}) shushes her: ${owl.shushes - beforeJump} more, "${owl.lastSaid ?? ''}"`);

  // Mid-script, measured during CARD: her wing and face answer, her words do not.
  say(
    !!midCard && midCard.ran && midCard.shushed === 1 && midCard.stayedOnScript && midCard.stillSpeaking && midCard.wingLow <= SHUSH_WING_X * 0.5,
    `mid-card-script (measured in CARD): a ${midCard?.travelled.toFixed(1) ?? '?'} m sprint (running: ${midCard?.ran ?? false}) shushed her ${midCard?.shushed ?? '?'} time(s) with her free wing ` +
      `(rotation.x down to ${midCard?.wingLow.toFixed(2) ?? '?'}; the full lift is ${SHUSH_WING_X}) — her words stayed on the card's lines (${midCard?.stayedOnScript ?? false}) and the script went on (${midCard?.stillSpeaking ?? false})`,
  );
  // Her wings at their widest — the card flap (CARD) and the shush wing (just above) — reach past
  // her solid only where no child can stand: over her desk.
  const bins = [...wingsWide.bins].sort((a, b) => a - b);
  const standable = [...wingsWide.standable].sort((a, b) => a - b);
  say(
    wingsWide.frames > 0 && standable.length === 0,
    `her wings at their widest (the card flap and the shush, measured live on ${wingsWide.frames} frames${wingsWide.frames ? '' : ' — NONE: this asserts nothing'}) reach ${wingsWide.furthest.toFixed(3)} m from her middle; ` +
      `past her solid (r ${owlSolidRadius.toFixed(3)}) at bearings ${bins.join(', ') || 'none'}°, and a child can stand against her solid at ${standable.length} of them` +
      `${standable.length ? ` (${standable.join(', ')}°): a wing through a child` : ' — over the desk, where nobody can'}`,
  );
  note(`SHUSH: a run of ${SHUSH_RUN_SECONDS} s, cooldown ${SHUSH_COOLDOWN_SECONDS} s (LibraryOwl.ts); ${owl.shushes} shushes in all; the screen ${SCREEN.width}×${SCREEN.height}; ${child.frames} frames stepped so far`);
}

// ── Track B (#718: the story cushions and the library's children, plan Steps 7-8) adds its clauses below this line. ──

/**
 * **SIT** (#718, plan Step 7) — the real child walks onto one of her story
 * cushions on the stick, presses its Sit chip and sits down to listen:
 * riding, posture `'listening'`, on the cushion's middle with her root on the
 * floor, facing the storyteller's chair. Then, measured on her drawn body on
 * every frame of two seconds' sitting (the pose sways, so one frame could pass
 * by luck of phase): her lowest drawn point and each of her soles on the
 * floor, and her hip pivot on the cushion's top, to the tolerances of
 * `scripts/lib/seatedPose.mts`. While she sits no Read chip is offered, her
 * cushion offers 'Get up' and the other offers nothing. 'Get up' stands her
 * where she sat, on the cushion's top (where her feet were before she sat, and
 * inside no solid there), and she walks off it onto the floor; sat down again,
 * a jump stands her up, with no hop in it.
 *
 * Proved red by hand: a leg rotated in `applyListeningPose` — one leg (its
 * sole, `seatedErrors`' `soles`) or both (her lowest point too). The whole
 * child's lowest point alone could not see one leg lifted: the other sole
 * still touches the floor (`seatedPose.mts` has the numbers).
 */
console.log('\nSIT — the real child walks onto a story cushion, sits down to listen, and gets up again:');
{
  const player = child.player;
  const seatId = LIBRARY_PLAYER_SEATS[0];
  const cushion = libraryCushion(seatId);
  const cushionTop = libraryCushionSize().top;
  const sitId = `library-sit:${seatId}`;
  const otherId = `library-sit:${LIBRARY_PLAYER_SEATS[1]}`;
  const zones = (): InteractZone[] => library.interactZones();
  const zone = (id: string): InteractZone | undefined => zones().find((candidate) => candidate.id === id);
  const actions = (id: string): readonly ZoneAction[] => zone(id)?.actions?.() ?? [];
  /** The Read chips offered right now (Step 5's `library-book:<id>` zones). */
  const readChips = (): number => zones().filter((candidate) => candidate.id.startsWith('library-book:')).length;
  /** The readable books drawn on the shelves (Step 5's `library.book.<id>` meshes — READABLE's own name pattern, never an outline `<…>.outline`): what arms the Read-chip half below. */
  let drawnReadable = 0;
  library.roomRoot.traverse((node) => {
    if (node instanceof Mesh && /^library\.book\.[^.]+$/.test(node.name)) drawnReadable += 1;
  });
  /**
   * How hard to push the stick for the last stretch onto the cushion: the
   * amount at which, let go, she coasts {@link ONTO_COAST} at most — from her
   * own braking (`v² / 2·PLAYER_DECELERATION`, with `v` the stick's share of
   * `PLAYER_MAX_SPEED`). Full tilt would coast 0.8 m, off the far side of a
   * 0.45 m cushion.
   */
  const ONTO_COAST = 0.1;
  const lightTouch = Math.min(1, Math.sqrt(2 * PLAYER_DECELERATION * ONTO_COAST) / PLAYER_MAX_SPEED);
  /**
   * Walk her onto room-local (x, z) on the stick and let her come to rest
   * there. **The stick stays held until she is over the spot**: a solid within
   * a step of the floor — the cushion, since PR #722 — is climbed only while
   * she is walking *into* it (`Player.update` asks `walkingOntoStep` of the
   * stick's own direction); let go short of it and coasting, she meets its
   * side as a wall and stops at its face. Full tilt from afar, then the light
   * touch above for the last stretch.
   */
  const walkOnto = (x: number, z: number): void => {
    for (let frame = 0; frame < Math.round(8 / CHILD_DT); frame += 1) {
      const here = child.room();
      const left = Math.hypot(x - here.x, z - here.z);
      if (left <= ONTO_COAST) break;
      child.step(child.towards(x - here.x, z - here.z, false, left > 1.6 ? 1 : lightTouch));
    }
    child.run(1);
  };
  const offCentre = (): number => Math.hypot(child.room().x - cushion.at.x, child.room().z - cushion.at.z);
  const feet = (): number => player.position.y - LIBRARY_FLOOR_Y; // flat-ok: the reading room is its own flat space at (-600, -600), off the sphere; her height above its one floor
  const facingChair = (libraryFacingStoryChair(cushion.at) * Math.PI) / 180;
  /** Where she comes from: out from the cushion, away from the storyteller, into the room. */
  const away = facingChair + Math.PI;

  // Her two cushions carry a Sit chip, and no others: the library's children take the other three.
  const sitZones = zones()
    .filter((candidate) => candidate.id.startsWith('library-sit:'))
    .map((candidate) => candidate.id)
    .sort();
  const wanted = LIBRARY_PLAYER_SEATS.map((id) => `library-sit:${id}`).sort();
  say(sitZones.join(' ') === wanted.join(' '), `Sit chips on ${sitZones.join(', ') || 'no cushion'} (wanted ${wanted.join(', ')}: her two cushions, never a child's)`);

  // She walks onto the cushion from 2.5 m out, on the stick: a low solid she steps up onto while walking into it.
  const start = { x: cushion.at.x + Math.sin(away) * 2.5, z: cushion.at.z + Math.cos(away) * 2.5 };
  const startClear = roomFor(physics, OX + start.x, OZ + start.z, LIBRARY_FLOOR_Y);
  child.stand(start.x, start.z, libraryFacingStoryChair(cushion.at));
  walkOnto(cushion.at.x, cushion.at.z);
  say(
    startClear && offCentre() <= 0.3 && Math.abs(feet() - cushionTop) <= HER_FEET_TOLERANCE,
    `from (${start.x.toFixed(2)}, ${start.z.toFixed(2)}) (clear floor: ${startClear}) she walks onto ${seatId} and comes to rest ` +
      `${offCentre().toFixed(2)} m from its middle (0.3 allowed), her feet ${feet().toFixed(3)} m up on its top (${cushionTop.toFixed(3)}; the stick at ${lightTouch.toFixed(2)} for the last stretch)`,
  );

  // The chip she is offered standing there — and, for the control below, the Read chips while she stands.
  const sitZone = zone(sitId);
  const press = actions(sitId).find((action) => action.id === PRIMARY_ACTION);
  const reach = sitZone ? Math.hypot(player.position.x - sitZone.standX, player.position.z - sitZone.standZ) : Infinity;
  say(
    !!sitZone && press?.label === LIBRARY_CHIPS.sit && reach <= standRadiusOf(sitZone),
    `standing on it, ${sitId} offers '${press?.label ?? 'nothing'}' (wanted '${LIBRARY_CHIPS.sit}'), ` +
      `${reach.toFixed(2)} m from its stand, inside its ${sitZone ? standRadiusOf(sitZone) : '?'} m reach`,
  );
  const readStanding = readChips();

  // Sit, then two seconds sitting, measured on every frame and the worst kept.
  press?.run();
  const seatedFrames = Math.round(2 / CHILD_DT);
  let ridingHeld = true;
  let postureHeld = true;
  let worstSlide = 0;
  let worstRoot = 0;
  let worstFloor = 0;
  let worstSoles = 0;
  let worstSeat = 0;
  let lowestAtWorst = Number.NaN;
  let solesAtWorst = { left: Number.NaN, right: Number.NaN };
  let hipAtWorst = Number.NaN;
  for (let i = 0; i < seatedFrames; i += 1) {
    child.step();
    ridingHeld &&= player.riding;
    postureHeld &&= player.ridePosture === 'listening';
    worstSlide = Math.max(worstSlide, offCentre());
    worstRoot = Math.max(worstRoot, Math.abs(feet()));
    const errors = seatedErrors(player.model, LIBRARY_FLOOR_Y, LIBRARY_FLOOR_Y + cushionTop);
    // `!(a <= b)` rather than `a > b`, so a NaN measure is kept as the worst and fails.
    if (!(errors.floor <= worstFloor)) {
      worstFloor = errors.floor;
      lowestAtWorst = errors.lowestY;
    }
    if (!(errors.soles <= worstSoles)) {
      worstSoles = errors.soles;
      solesAtWorst = errors.soleY;
    }
    if (!(errors.seat <= worstSeat)) {
      worstSeat = errors.seat;
      hipAtWorst = errors.hipY;
    }
  }
  const turn = Math.abs(Math.atan2(Math.sin(player.facing - facingChair), Math.cos(player.facing - facingChair)));
  say(
    ridingHeld && postureHeld,
    `pressing '${LIBRARY_CHIPS.sit}' sits her down: riding and posture 'listening' on all ${seatedFrames} frames (now riding ${player.riding}, '${player.ridePosture}')`,
  );
  say(
    worstSlide <= 1e-3 && worstRoot <= 1e-6,
    `on the cushion's middle with her root on the floor: ${(worstSlide * 1000).toFixed(2)} mm off its centre at worst (1 mm allowed), her root ${(worstRoot * 1000).toFixed(3)} mm off the floor`,
  );
  say(turn <= 0.01, `facing the storyteller's chair: ${player.facing.toFixed(3)} rad, the chair's bearing ${facingChair.toFixed(3)} (${turn.toFixed(4)} rad round)`);
  say(
    worstFloor <= FLOOR_TOLERANCE && worstSoles <= FLOOR_TOLERANCE,
    `her feet on the floor: her lowest drawn point at worst ${(worstFloor * 1000).toFixed(1)} mm off it, and the worse sole ` +
      `${(worstSoles * 1000).toFixed(1)} mm (left y ${solesAtWorst.left.toFixed(4)}, right y ${solesAtWorst.right.toFixed(4)}), over ${seatedFrames} frames ` +
      `(y ${lowestAtWorst.toFixed(4)}; ${(FLOOR_TOLERANCE * 1000).toFixed(0)} mm allowed, each)`,
  );
  say(
    worstSeat <= SEAT_TOLERANCE,
    `her hips on the cushion: her hip pivot at worst ${(worstSeat * 1000).toFixed(1)} mm off its top over ${seatedFrames} frames ` +
      `(y ${hipAtWorst.toFixed(4)} against ${cushionTop.toFixed(4)}; ${(SEAT_TOLERANCE * 1000).toFixed(0)} mm allowed)`,
  );

  // While she sits: no Read chip, 'Get up' on her cushion, nothing on the other.
  const readSeated = readChips();
  if (drawnReadable > 0 || readStanding > 0) {
    // Armed by either sign that the shelves are readable: books drawn, or Read chips offered. Drawn
    // books with no chip while she stands is a red too — the control could not have said no.
    say(
      readStanding > 0 && readSeated === 0 && (drawnReadable === 0 || readStanding === drawnReadable),
      `no Read chip while she sits: ${readSeated} offered (CONTROL: standing, ${readStanding} were, ` +
        `for ${drawnReadable} readable books drawn as 'library.book.*')`,
    );
  } else {
    note(
      `SIT asserts nothing about Read chips in this build: no readable book is drawn (0 'library.book.*' meshes; ${readStanding} standing / ${readSeated} seated ` +
        `'library-book:' zones). Track A's Step 5 draws them; this half arms itself when they land`,
    );
  }
  const seatedOffer = actions(sitId);
  say(
    zone(sitId)?.selectableWhileRiding === true && seatedOffer.length === 1 && seatedOffer[0]?.id === 'get-up' && seatedOffer[0].label === LIBRARY_CHIPS.getUp,
    `sitting, ${sitId} offers ${seatedOffer.map((action) => `'${action.label}'`).join(', ') || 'nothing'} (wanted '${LIBRARY_CHIPS.getUp}' alone), ` +
      `and stays selectable while she rides: ${zone(sitId)?.selectableWhileRiding === true}`,
  );
  const otherOffer = actions(otherId);
  say(
    otherOffer.length === 0 && library.playerIsSeated,
    `${otherId} offers ${otherOffer.map((action) => `'${action.label}'`).join(', ') || 'nothing'} while she sits on ${seatId} (a chip there could only refuse); ` +
      `playerIsSeated ${library.playerIsSeated}`,
  );

  // 'Get up': up at once, where she sat — on the cushion's top, where her feet were before she
  // sat (the hotel nap's way off a mattress) — and she walks off it. Her body there, at the top's
  // height, is inside no solid: the put-down rule's own clause 3, asked of the resolver.
  seatedOffer[0]?.run();
  const upByChip = !player.riding && !library.playerIsSeated;
  const upAt = child.room();
  const upOff = Math.hypot(upAt.x - cushion.at.x, upAt.z - cushion.at.z);
  const upFeet = feet();
  // Asked of the world her body lives in (#891), past her own capsule: 0 clear, 1 touching a solid.
  const upOverlap = world.physics.standsClear({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, player.position.x, player.position.y, player.position.z, {
    exclude: (player as unknown as { body: CharacterBody }).body.collider,
    people: false,
  })
    ? 0
    : 1;
  child.run(0.5);
  const restOff = Math.hypot(child.room().x - cushion.at.x, child.room().z - cushion.at.z);
  say(
    upByChip && upOff <= 0.05 && Math.abs(upFeet - cushionTop) <= HER_FEET_TOLERANCE && upOverlap <= 1e-3 && restOff <= 0.05 && Math.abs(feet() - cushionTop) <= HER_FEET_TOLERANCE,
    `'${LIBRARY_CHIPS.getUp}' stands her up (riding ${player.riding}, seated ${library.playerIsSeated}) where she sat: ${upOff.toFixed(3)} m from the cushion's middle ` +
      `(0.05 allowed), her feet ${upFeet.toFixed(3)} m up on its top (${cushionTop.toFixed(3)}), her body there inside no solid (${upOverlap === 0 ? 'clear' : 'TOUCHING ONE'}); ` +
      `half a second on she still stands there, at (${child.room().x.toFixed(2)}, ${child.room().z.toFixed(2)}), ${restOff.toFixed(3)} m off its middle, her feet ${feet().toFixed(3)} m up`,
  );
  const leaving = child.room();
  child.run(0.6, child.towards(Math.sin(away), Math.cos(away)));
  const walked = Math.hypot(child.room().x - leaving.x, child.room().z - leaving.z);
  say(
    walked >= 1 && Math.abs(feet()) <= HER_FEET_TOLERANCE && !player.riding,
    `and walks off it: ${walked.toFixed(2)} m in 0.6 s on the stick (at least 1), back on the floor (her feet ${feet().toFixed(3)} m up)`,
  );

  // Sat down again, a jump stands her up — one press, one frame — and is no hop.
  walkOnto(cushion.at.x, cushion.at.z);
  actions(sitId)
    .find((action) => action.id === PRIMARY_ACTION)
    ?.run();
  child.step();
  const satAgain = player.riding && library.playerIsSeated;
  child.input.pressVirtual('jump');
  child.step();
  const upByJump = !player.riding && !library.playerIsSeated;
  let highest = -Infinity;
  for (let i = 0; i < 30; i += 1) {
    child.step();
    highest = Math.max(highest, feet());
  }
  say(
    satAgain && upByJump && highest <= cushionTop + HER_FEET_TOLERANCE && !player.riding,
    `sat down again (${satAgain}), a press of jump and one frame stand her up (${upByJump}), with no hop: ` +
      `her feet at most ${highest.toFixed(3)} m up over the next 30 frames (the cushion's top ${cushionTop.toFixed(3)})`,
  );
  note(
    `SIT on ${seatId} at (${cushion.at.x}, ${cushion.at.z}), top ${cushionTop.toFixed(3)}; ${seatedFrames} seated frames measured; ` +
      `worst lowest point ${(worstFloor * 1000).toFixed(1)} mm, worst sole ${(worstSoles * 1000).toFixed(1)} mm, worst hip ${(worstSeat * 1000).toFixed(1)} mm; ` +
      `${child.frames} frames stepped so far`,
  );
}

/**
 * **KIDS** (#718, plan Step 8) — the library's three children, measured on the
 * real crowd and the real collision world:
 *
 * 1. Three children, met in the crowd (`library.children`), each driven by her
 *    own `LibraryKidDriver`, each model under `kidsRoot` (in the scene, an
 *    identity transform, shown while she is inside).
 * 2. The seats apart: every child's cushion ≥ `SEPARATION` from the others'
 *    and ≥ `PLAYER_SEPARATION` from the player's two (the numbers behind
 *    `LibraryKids.ts`'s load-time throw).
 * 3. Every leg a child can walk — her circuit (the wrap included), her way to
 *    the rug and the same way back — swept every 0.1 m with a body of
 *    `NPC_RADIUS` + 0.05 against the real world; the last leg to the seat only
 *    as far as her walk goes (`libraryKidSeatArrive`: the cushion is a solid).
 *    Every leg keeps `PLAYER_SEPARATION` − 0.1 from the player's cushions (a
 *    brush, never a block) and `SEPARATION` from the other children's seats.
 * 4. At every route node a child-sized body is pushed ≤ 1 cm by the resolver.
 * 5. With the real child inside for 60 s, every child strolls her own aisle:
 *    metres walked, feet within 2 cm of the floor, no step over `NPC_RADIUS`·2
 *    (`check:jitter`'s bound), never off her circuit by more than
 *    `KID_ROUTE_ARRIVE` + 0.15, never marked elsewhere.
 * 6. With the real child in the garden for 5 s, every child moves exactly 0
 *    (marked elsewhere, #362) and their root is hidden.
 * 7. **The story-time rehearsal**, the way `storyTime.ts` (Step 9) will do it:
 *    `summon()` all three — every one reaches her cushion's edge, turned to the
 *    storyteller's chair, none gives up; `beginSeated` + `markSeated` — hips
 *    on the cushion, soles on the floor (`seatedPose.mts`), nobody drifts; the
 *    real child walks at a seated one and the seated child is furniture (she
 *    does not move, the player is held off); `endSeated` + `dismiss` — every
 *    child is off her cushion and back on her own aisle, strolling.
 *
 * Proved red by `LIBRARY_CHECK_MUTATE=block-route` (a 0.8 m disc on the last
 * point of Lark's way to the rug: the sweep and the node clause name the leg)
 * and by hand (the handoff has the transcripts).
 */
console.log("\nKIDS — the library's three children: their aisles, their ways to the rug, and their seats:");
{
  const kids = library.children;
  const plans = LIBRARY_KID_PLANS;
  const SWEEP_STEP = 0.1;
  const SWEEP_RADIUS = NPC_RADIUS + 0.05;
  /** A brush against a seated player's separation disc, never a block: the plan's − 0.1. */
  const PLAYER_SEAT_BRUSH = 0.1;
  /** How far off her circuit a strolling child may wander: the stroll's own arrival radius and a resolver's nudge. */
  const OFF_AISLE = KID_ROUTE_ARRIVE + 0.15;
  /** The rehearsal's own bounds: a gathering, a sitting, a dismissal (Step 9 owns the game's `GATHER_TIMEOUT`). */
  const GATHER_SECONDS = 40;
  const DISMISS_SECONDS = 40;
  const seatArrive = libraryKidSeatArrive();
  const cushionRadius = libraryCushionSize().radius;
  const cushionTop = libraryCushionSize().top;
  const toWorld = (point: LocalPoint): LocalPoint => ({ x: OX + point.x, z: OZ + point.z });
  const label = (point: LocalPoint): string => `(${point.x.toFixed(1)}, ${point.z.toFixed(1)})`;
  const root = library.kidsRoot;

  // 1. Three children, met in the crowd.
  say(plans.length === 3 && kids.length === plans.length, `${kids.length} children met in the crowd for ${plans.length} plans (${plans.map((plan) => plan.name).join(', ')}; three wanted)`);
  const underRoot = kids.filter((kid) => kid.model.root.parent === root).length;
  const identity = root.position.lengthSq() === 0 && root.quaternion.w === 1 && root.scale.x === 1 && root.scale.y === 1 && root.scale.z === 1;
  say(
    underRoot === kids.length && scene.children.includes(root) && identity && root.visible === library.playerIsInside,
    `every child's model hangs under '${root.name}' (${underRoot} of ${kids.length}), in the scene (${scene.children.includes(root)}), an identity transform (${identity}), ` +
      `shown exactly while she is inside (visible ${root.visible}, inside ${library.playerIsInside})`,
  );
  say(
    kids.length > 0 && kids.every((kid) => kid.body.driver === kid.driver && kid.driver.name === 'library-kid'),
    `each body is driven by its own LibraryKidDriver: ${kids.map((kid) => `${kid.plan.name} by '${kid.body.driver.name}'`).join(', ') || 'nobody'} (never a wander or waypoint driver)`,
  );

  // 2. The seats apart.
  const seatOf = (plan: LibraryKidPlan): LocalPoint => libraryCushion(plan.seat).at;
  let kidPair = { apart: Infinity, who: '' };
  let playerPair = { apart: Infinity, who: '' };
  for (let i = 0; i < plans.length; i += 1) {
    const a = plans[i]!;
    for (let j = i + 1; j < plans.length; j += 1) {
      const b = plans[j]!;
      const apart = Math.hypot(seatOf(a).x - seatOf(b).x, seatOf(a).z - seatOf(b).z);
      if (apart < kidPair.apart) kidPair = { apart, who: `${a.seat} and ${b.seat}` };
    }
    for (const id of LIBRARY_PLAYER_SEATS) {
      const seat = libraryCushion(id).at;
      const apart = Math.hypot(seatOf(a).x - seat.x, seatOf(a).z - seat.z);
      if (apart < playerPair.apart) playerPair = { apart, who: `${a.seat} and the player's ${id}` };
    }
  }
  say(
    kidPair.apart >= SEPARATION && playerPair.apart >= PLAYER_SEPARATION,
    `the seats are apart: the nearest two children's cushions ${kidPair.apart.toFixed(2)} m (${kidPair.who}; SEPARATION ${SEPARATION.toFixed(2)} wanted), ` +
      `the nearest child's cushion to a player's ${playerPair.apart.toFixed(2)} m (${playerPair.who}; PLAYER_SEPARATION ${PLAYER_SEPARATION.toFixed(2)} wanted)`,
  );

  // `block-route`: a 0.8 m disc on the last point of Lark's way to the rug —
  // her leg into it and her leg out of it are both shut to a child.
  const lark = plans.find((plan) => plan.name === 'Lark');
  const blockedPoint = lark?.toSeat[lark.toSeat.length - 1];
  const blocker = mutating('block-route') && blockedPoint ? blockDisc(OX + blockedPoint.x, OZ + blockedPoint.z, 0.8, 'block-route') : null;
  if (blocker && blockedPoint) note(`DROPPED a 0.8 m disc on Lark's ${label(blockedPoint)} on purpose — this run must go red naming that leg`);

  // 3. Every leg, swept.
  interface Leg {
    readonly who: string;
    readonly way: string;
    readonly from: LocalPoint;
    readonly to: LocalPoint;
    /** The seat this leg ends at, so its own seat is not a seat it must keep away from. */
    readonly ownSeat: string;
    /** How far along the leg the sweep runs, 0..1: short of the seat, where her walk ends. */
    readonly until: number;
  }
  const legs: Leg[] = [];
  for (const plan of plans) {
    const circuit = libraryKidCircuit(plan);
    for (let i = 0; i < circuit.length; i += 1) {
      legs.push({ who: plan.name, way: 'circuit', from: circuit[i]!, to: circuit[(i + 1) % circuit.length]!, ownSeat: plan.seat, until: 1 });
    }
    const rug = libraryKidRugRoute(plan);
    for (let i = 0; i + 1 < rug.length; i += 1) {
      const from = rug[i]!;
      const to = rug[i + 1]!;
      const last = i + 2 === rug.length;
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      const until = last ? Math.max(0, 1 - seatArrive / length) : 1;
      legs.push({ who: plan.name, way: 'way to the rug', from, to, ownSeat: plan.seat, until });
      legs.push({ who: plan.name, way: 'way back', from: to, to: from, ownSeat: plan.seat, until: 1 });
    }
  }
  // `resident-in-den`: a waypoint at the den's middle, as if a child's route
  // went in there — the den-avoidance clause below must go red naming it.
  const denMiddle = { x: (LIBRARY_DEN_INNER.west - LIBRARY_INNER_X) / 2, z: (LIBRARY_DEN_INNER.north + LIBRARY_DEN_INNER.south) / 2 };
  if (mutating('resident-in-den')) {
    const first = plans[0];
    const from = first ? libraryKidCircuit(first)[0] : undefined;
    if (first && from) {
      legs.push({ who: first.name, way: 'circuit', from, to: denMiddle, ownSeat: first.seat, until: 1 });
      note(`INJECTED a waypoint at the den's middle ${label(denMiddle)} into ${first.name}'s circuit on purpose — this run must go red`);
    }
  }
  /** How far room-local (x, z) is from the secret den — the region `libraryDenContains` owns — in plan; 0 inside it. */
  const denBox = {
    minX: LIBRARY_DEN_INNER.west - LIBRARY_WALL_HALF,
    maxX: -LIBRARY_INNER_X,
    minZ: LIBRARY_DEN_INNER.north - LIBRARY_WALL_HALF,
    maxZ: LIBRARY_DEN_INNER.south + LIBRARY_WALL_HALF,
  };
  const fromDen = (x: number, z: number): number =>
    Math.hypot(Math.max(denBox.minX - x, 0, x - denBox.maxX), Math.max(denBox.minZ - z, 0, z - denBox.maxZ));
  // The control on that ruler: the den's middle is in it, and its own box agrees with the owner.
  if (!libraryDenContains(denMiddle.x, denMiddle.z) || fromDen(denMiddle.x, denMiddle.z) !== 0 || libraryDenContains(denBox.maxX + 0.01, denMiddle.z)) {
    throw new Error("KIDS: the den-avoidance ruler disagrees with libraryDenContains — fix the ruler before trusting the clause");
  }
  const DEN_KEEP = NPC_RADIUS + 0.2;
  let nearestDen = { apart: Infinity, who: '' };
  let stations = 0;
  let blockedLegs = 0;
  let nearestPlayerSeat = { apart: Infinity, who: '' };
  let nearestOtherSeat = { apart: Infinity, who: '' };
  const circuitLegs = legs.filter((leg) => leg.way === 'circuit').length;
  const rugLegs = legs.filter((leg) => leg.way === 'way to the rug').length;
  for (const leg of legs) {
    const length = Math.hypot(leg.to.x - leg.from.x, leg.to.z - leg.from.z);
    // The way back's first leg starts where her walk ended: `seatArrive` out from the seat.
    const start = leg.way === 'way back' && leg.from === libraryCushion(leg.ownSeat).at ? Math.min(1, seatArrive / length) : 0;
    let blockedAt: LocalPoint | null = null;
    for (let s = start * length; s <= leg.until * length + 1e-9; s += SWEEP_STEP) {
      const t = length === 0 ? 0 : s / length;
      const x = leg.from.x + (leg.to.x - leg.from.x) * t;
      const z = leg.from.z + (leg.to.z - leg.from.z) * t;
      stations += 1;
      if (!roomFor(physics, OX + x, OZ + z, LIBRARY_FLOOR_Y, SWEEP_RADIUS) && !blockedAt) blockedAt = { x, z };
      const apartFromDen = fromDen(x, z);
      if (apartFromDen < nearestDen.apart) nearestDen = { apart: apartFromDen, who: `${leg.who}'s ${leg.way} ${label(leg.from)} → ${label(leg.to)} at ${label({ x, z })}` };
      for (const id of LIBRARY_PLAYER_SEATS) {
        const seat = libraryCushion(id).at;
        const apart = Math.hypot(x - seat.x, z - seat.z);
        if (apart < nearestPlayerSeat.apart) nearestPlayerSeat = { apart, who: `${leg.who}'s ${leg.way} ${label(leg.from)} → ${label(leg.to)} at ${label({ x, z })}, to ${id}` };
      }
      for (const other of plans) {
        if (other.seat === leg.ownSeat) continue;
        const seat = seatOf(other);
        const apart = Math.hypot(x - seat.x, z - seat.z);
        if (apart < nearestOtherSeat.apart) nearestOtherSeat = { apart, who: `${leg.who}'s ${leg.way} ${label(leg.from)} → ${label(leg.to)} at ${label({ x, z })}, to ${other.name}'s ${other.seat}` };
      }
    }
    if (blockedAt) {
      blockedLegs += 1;
      say(false, `${leg.who}'s ${leg.way}: the leg ${label(leg.from)} → ${label(leg.to)} is blocked at (${blockedAt.x.toFixed(2)}, ${blockedAt.z.toFixed(2)}) for a body of ${SWEEP_RADIUS.toFixed(2)} m`);
    }
  }
  say(
    blockedLegs === 0 && stations > 0,
    `${legs.length} legs (${circuitLegs} circuit legs, the wraps included; ${rugLegs} to the rug, the last of each only to ${seatArrive.toFixed(2)} m from the seat; ${rugLegs} back) ` +
      `swept every ${SWEEP_STEP} m with a ${SWEEP_RADIUS.toFixed(2)} m body: ${stations} stations, ${blockedLegs} legs blocked`,
  );
  say(
    stations > 0 && nearestDen.apart >= DEN_KEEP,
    `the children keep out of the secret den: every one of ${legs.length} legs (circuits, ways to the rug and back) stays ${DEN_KEEP.toFixed(2)} m (NPC_RADIUS + 0.2) ` +
      `from the region libraryDenContains owns — the leaf swings inside it — the nearest ${nearestDen.apart.toFixed(2)} m, ${nearestDen.who}`,
  );
  say(
    nearestPlayerSeat.apart >= PLAYER_SEPARATION - PLAYER_SEAT_BRUSH,
    `every leg keeps ${(PLAYER_SEPARATION - PLAYER_SEAT_BRUSH).toFixed(2)} m from the player's cushions (PLAYER_SEPARATION less a ${PLAYER_SEAT_BRUSH} m brush): the nearest is ${nearestPlayerSeat.apart.toFixed(2)} m, ${nearestPlayerSeat.who}`,
  );
  say(
    nearestOtherSeat.apart >= SEPARATION,
    `every leg keeps SEPARATION (${SEPARATION.toFixed(2)} m) from the other children's seats: the nearest is ${nearestOtherSeat.apart.toFixed(2)} m, ${nearestOtherSeat.who}`,
  );

  // 4. A child-sized body at every route node is pushed almost nowhere: a
  // body 10 mm thinner than a child (the old resolver's allowance, a push of
  // up to 10 mm) has room there, stood on the floor (#891: `roomFor`).
  {
    let nodes = 0;
    const blockedNodes: string[] = [];
    for (const plan of plans) {
      const rug = libraryKidRugRoute(plan);
      const points = [...libraryKidCircuit(plan), ...rug.slice(0, rug.length - 1)];
      for (const point of points) {
        nodes += 1;
        if (!roomFor(physics, OX + point.x, OZ + point.z, LIBRARY_FLOOR_Y, NPC_RADIUS - 0.01)) blockedNodes.push(`${plan.name}'s ${label(point)}`);
      }
    }
    say(
      nodes > 0 && blockedNodes.length === 0,
      `at every one of ${nodes} route nodes a child-sized body (r ${NPC_RADIUS} less the 10 mm allowed) has room on the floor: ${blockedNodes.length} without${blockedNodes.length ? ` — ${blockedNodes.slice(0, 4).join(', ')}` : ''}`,
    );
  }
  if (blocker !== null) unblock(blocker);

  // The real child stands at the desk's front for the rest, out of every route and every aisle.
  const desk = LIBRARY_DESK_STAND;
  child.stand(desk.x, desk.z, desk.facing);
  const circuitsWorld = kids.map((kid) => libraryKidCircuit(kid.plan).map(toWorld));
  const offCircuit = (index: number, x: number, z: number): number => {
    const circuit = circuitsWorld[index]!;
    let nearest = Infinity;
    for (let i = 0; i < circuit.length; i += 1) nearest = Math.min(nearest, segmentDistance(circuit[i]!, circuit[(i + 1) % circuit.length]!, { x, z }));
    return nearest;
  };
  const stepOf = (kid: (typeof kids)[number], last: { x: number; z: number }): number => Math.hypot(kid.body.position.x - last.x, kid.body.position.z - last.z);
  const feetOf = (kid: (typeof kids)[number]): number => Math.abs(kid.body.position.y - LIBRARY_FLOOR_Y); // flat-ok: the reading room is its own flat space at (-600, -600), off the sphere; her height above its one floor
  const marked = (kid: (typeof kids)[number]): boolean => world.npcs.markedElsewhere.includes(kid.body);

  // 5. Sixty seconds of strolling, with her inside.
  {
    const seconds = 60;
    const walked = kids.map(() => 0);
    const maxStep = kids.map(() => 0);
    const maxFeet = kids.map(() => 0);
    const maxOff = kids.map(() => 0);
    let markedFrames = 0;
    let leftTheRoom = 0;
    const last = kids.map((kid) => ({ x: kid.body.position.x, z: kid.body.position.z }));
    for (let frame = 0; frame < Math.round(seconds / CHILD_DT); frame += 1) {
      child.step();
      kids.forEach((kid, i) => {
        const step = stepOf(kid, last[i]!);
        walked[i] = walked[i]! + step;
        maxStep[i] = Math.max(maxStep[i]!, step);
        maxFeet[i] = Math.max(maxFeet[i]!, feetOf(kid));
        maxOff[i] = Math.max(maxOff[i]!, offCircuit(i, kid.body.position.x, kid.body.position.z));
        last[i] = { x: kid.body.position.x, z: kid.body.position.z };
        if (marked(kid)) markedFrames += 1;
        if (spaceAt(kid.body.position.x, kid.body.position.z) !== SPACE_LIBRARY) leftTheRoom += 1;
      });
    }
    const each = (values: readonly number[], unit: string, digits: number): string => kids.map((kid, i) => `${kid.plan.name} ${values[i]!.toFixed(digits)}${unit}`).join(', ');
    say(
      kids.length > 0 && walked.every((metres) => metres >= 2) && markedFrames === 0 && leftTheRoom === 0,
      `with her inside for ${seconds} s every child strolled her aisle: ${each(walked, ' m', 1)} walked (at least 2 each), ` +
        `none marked elsewhere (${markedFrames} child-frames), none left the room (${leftTheRoom})`,
    );
    say(
      // flat-ok: `feetOf` is her height above the reading room's own flat floor (its own space at (-600, -600), off the sphere)
      kids.length > 0 && maxFeet.every((feet) => feet <= 0.02) && maxStep.every((step) => step <= NPC_RADIUS * 2),
      `their feet stayed within ${Math.max(...maxFeet, 0).toFixed(3)} m of the floor (0.02 allowed) and no step in any frame was over ${Math.max(...maxStep, 0).toFixed(3)} m ` +
        `(${(NPC_RADIUS * 2).toFixed(2)} allowed, check:jitter's own bound)`,
    );
    say(
      kids.length > 0 && maxOff.every((off) => off <= OFF_AISLE),
      `each kept to her own aisle: at most ${each(maxOff, ' m', 2)} off her circuit (${OFF_AISLE.toFixed(2)} allowed: the stroll's arrival radius and a nudge)`,
    );
  }

  // 6. Five seconds with her in the garden: frozen, hidden.
  {
    const left = quietly(() => library.requestEnterDoor());
    child.step();
    const outside = !library.playerIsInside && spaceAt(child.player.position.x, child.player.position.z) === SPACE_GARDEN;
    const before = kids.map((kid) => kid.body.position.clone());
    for (let frame = 0; frame < Math.round(5 / CHILD_DT); frame += 1) child.step();
    const moved = Math.max(0, ...kids.map((kid, i) => kid.body.position.distanceTo(before[i]!)));
    const frozen = kids.filter((kid) => marked(kid)).length;
    say(
      left && outside && moved === 0 && frozen === kids.length && !root.visible,
      `with her in the garden (through the door link: ${left}, outside ${outside}) for 5 s, the children moved exactly ${moved} m ` +
        `(marked elsewhere: ${frozen} of ${kids.length}) and their root is hidden (visible ${root.visible})`,
    );
    child.enter({ x: desk.x, z: desk.z, facing: desk.facing });
    child.step();
    say(library.playerIsInside && root.visible, `back inside at the desk's front, the children are shown again (visible ${root.visible})`);
  }

  // 7. The story-time rehearsal.
  {
    const chair = toWorld(LIBRARY_STORY_CHAIR.at);
    const bearingTo = (kid: (typeof kids)[number]): number => Math.atan2(chair.x - kid.body.position.x, chair.z - kid.body.position.z);
    const turnError = (kid: (typeof kids)[number]): number => {
      const wanted = bearingTo(kid);
      return Math.abs(Math.atan2(Math.sin(kid.body.facingAngle - wanted), Math.cos(kid.body.facingAngle - wanted)));
    };
    const seatDistance = (kid: (typeof kids)[number]): number => Math.hypot(kid.body.position.x - kid.driver.seat.x, kid.body.position.z - kid.driver.seat.z);

    // CONTROL for the furniture clause below, run now, while the children stroll their aisles far
    // from the rug: with nobody on it, the real child walking at the first child's cushion steps up
    // onto it (a low solid, climbed while walking into it) — so what holds her off it later is the
    // child sitting there, not the cushion's side.
    const sitter = kids[0]!;
    const sitterSeat = sitter.driver.seat;
    const approach = { x: sitterSeat.x - OX - 1.6, z: sitterSeat.z - OZ };
    const approachClear = roomFor(physics, OX + approach.x, OZ + approach.z, LIBRARY_FLOOR_Y);
    const playerFeet = (): number => child.player.position.y - LIBRARY_FLOOR_Y; // flat-ok: the reading room is its own flat space at (-600, -600), off the sphere; her height above its one floor
    /** A moderate push of the stick: her damped height lags under a full-tilt stride, and a seat is somewhere she slows down. */
    const SEAT_WALK = 0.6;
    // A push at a round thing's exact middle is a balance point: she slides off it to one side, sooner
    // or later by a hair's difference in the numbers. The walk is judged while it is still head on, and
    // ends once she is this far to the side. What she does after that is issue #1131, not proved here.
    const HEAD_ON = PLAYER_RADIUS / 2;
    const walkAtTheSeat = (): { highest: number; closest: number; nearestKid: number; held: number } => {
      child.stand(approach.x, approach.z, 90);
      let highest = -Infinity;
      let closest = Infinity;
      let nearestKid = Infinity;
      let held = 0;
      for (let frame = 0; frame < Math.round(1.5 / CHILD_DT); frame += 1) {
        child.step(child.towards(1, 0, false, SEAT_WALK));
        if (Math.abs(child.player.position.z - sitterSeat.z) > HEAD_ON) break;
        highest = Math.max(highest, playerFeet());
        closest = Math.min(closest, Math.hypot(child.player.position.x - sitterSeat.x, child.player.position.z - sitterSeat.z));
        if (closest <= cushionRadius + PLAYER_RADIUS + 0.1) held += CHILD_DT;
        for (const kid of kids) nearestKid = Math.min(nearestKid, kid.body.position.distanceTo(child.player.position));
      }
      child.run(1, child.towards(-1, 0));
      child.stand(desk.x, desk.z, desk.facing);
      return { highest, closest, nearestKid, held };
    };
    const empty = walkAtTheSeat();
    say(
      approachClear && empty.highest >= cushionTop - 0.05 && empty.nearestKid > PLAYER_SEPARATION,
      `CONTROL: from (${approach.x.toFixed(2)}, ${approach.z.toFixed(2)}) (clear floor: ${approachClear}) the real child walks at ${sitter.plan.name}'s empty ${sitter.plan.seat} ` +
        `and steps up onto it: her feet rise to ${empty.highest.toFixed(3)} m (its top ${cushionTop.toFixed(3)}, within 0.05: the damped height lags at a walk), ` +
        `${empty.closest.toFixed(2)} m from its middle at nearest, with the nearest child ${empty.nearestKid.toFixed(1)} m away the whole time (more than PLAYER_SEPARATION ${PLAYER_SEPARATION.toFixed(2)})`,
    );

    // Summoned: everybody to the edge of her cushion.
    for (const kid of kids) kid.driver.summon();
    const arrivedAt = kids.map(() => Number.NaN);
    let maxStep = 0;
    let elapsed = 0;
    const last = kids.map((kid) => ({ x: kid.body.position.x, z: kid.body.position.z }));
    while (elapsed < GATHER_SECONDS && !kids.every((kid) => kid.driver.arrived || kid.driver.gaveUp)) {
      child.step();
      elapsed += CHILD_DT;
      kids.forEach((kid, i) => {
        maxStep = Math.max(maxStep, stepOf(kid, last[i]!));
        last[i] = { x: kid.body.position.x, z: kid.body.position.z };
        if (Number.isNaN(arrivedAt[i]) && (kid.driver.arrived || kid.driver.gaveUp)) arrivedAt[i] = elapsed;
      });
    }
    const gaveUp = kids.filter((kid) => kid.driver.gaveUp).map((kid) => kid.plan.name);
    say(
      kids.length > 0 && kids.every((kid) => kid.driver.arrived),
      `summoned, every child reaches her cushion's edge in ${elapsed.toFixed(1)} s (${kids.map((kid, i) => `${kid.plan.name} ${arrivedAt[i]!.toFixed(1)} s`).join(', ')}; ${GATHER_SECONDS} allowed), ` +
        `${gaveUp.length === 0 ? 'none gave up' : `gave up: ${gaveUp.join(', ')}`}; no step over ${maxStep.toFixed(3)} m on the way`,
    );
    const standing = kids.map((kid) => seatDistance(kid));
    say(
      kids.every((kid, i) => standing[i]! >= cushionRadius + NPC_RADIUS - RESOLVER_SLACK && standing[i]! <= seatArrive + 0.1 && feetOf(kid) <= 0.02),
      `each stands at her cushion's edge, on the floor: ${kids.map((kid, i) => `${kid.plan.name} ${standing[i]!.toFixed(2)} m from the middle`).join(', ')} ` +
        `(the cushion's ${cushionRadius.toFixed(2)} plus her ${NPC_RADIUS.toFixed(2)} up to ${(seatArrive + 0.1).toFixed(2)}: the walk ends at ${seatArrive.toFixed(2)})`,
    );
    child.run(1.5);
    const turned = kids.map((kid) => turnError(kid));
    say(turned.every((error) => error <= 0.05), `waiting, each has turned to the storyteller's chair: ${kids.map((kid, i) => `${kid.plan.name} ${turned[i]!.toFixed(3)} rad off`).join(', ')} (0.05 allowed)`);

    // Sat, as story time sits them: root on the floor at the cushion's middle, facing the chair, her own phase.
    kids.forEach((kid, i) => {
      kid.body.beginSeated(kid.driver.seat.x, LIBRARY_FLOOR_Y, kid.driver.seat.z, kid.driver.seatFacing, i * 1.7);
      kid.driver.markSeated();
    });
    const seatedFrames = Math.round(2 / CHILD_DT);
    let worstFloor = 0;
    let worstSoles = 0;
    let worstSeat = 0;
    let worstDrift = 0;
    let seatedHeld = true;
    for (let frame = 0; frame < seatedFrames; frame += 1) {
      child.step();
      for (const kid of kids) {
        const errors = seatedErrors(kid.model, LIBRARY_FLOOR_Y, LIBRARY_FLOOR_Y + cushionTop);
        // `!(a <= b)`, so a NaN measure is kept as the worst and fails.
        if (!(errors.floor <= worstFloor)) worstFloor = errors.floor;
        if (!(errors.soles <= worstSoles)) worstSoles = errors.soles;
        if (!(errors.seat <= worstSeat)) worstSeat = errors.seat;
        worstDrift = Math.max(worstDrift, seatDistance(kid), Math.abs(kid.body.position.y - LIBRARY_FLOOR_Y)); // flat-ok: her root's height above the room's own flat floor, off the sphere
        seatedHeld &&= kid.body.seated && kid.driver.seated;
      }
    }
    say(
      kids.length > 0 && worstFloor <= FLOOR_TOLERANCE && worstSoles <= FLOOR_TOLERANCE && worstSeat <= SEAT_TOLERANCE,
      `sat on their cushions as story time sits them, over ${seatedFrames} frames: lowest drawn point at worst ${(worstFloor * 1000).toFixed(1)} mm off the floor, ` +
        `the worse sole ${(worstSoles * 1000).toFixed(1)} mm (${(FLOOR_TOLERANCE * 1000).toFixed(0)} allowed, each), hip pivot ${(worstSeat * 1000).toFixed(1)} mm off the cushion's top (${(SEAT_TOLERANCE * 1000).toFixed(0)} allowed)`,
    );
    say(seatedHeld && worstDrift <= 1e-6, `every child stayed seated on her cushion's middle with her root on the floor: ${(worstDrift * 1000).toFixed(3)} mm of drift at worst, seated held ${seatedHeld}`);

    // A seated child is furniture: the same walk, at the same cushion, with the child sitting on it.
    // The push-apart (`NpcSystem.separateFromPlayer`) gives the whole correction to the player,
    // through `Player.nudge`, which re-resolves her against the world with no step in it for a shove
    // from a seated child (`fromASeat`) — so the occupied cushion is a wall to her, the sitter never
    // moves, and nobody climbs onto a seated child.
    {
      const sitterBefore = sitter.body.position.clone();
      const occupied = walkAtTheSeat();
      const sitterMoved = sitter.body.position.distanceTo(sitterBefore);
      const side = cushionRadius + PLAYER_RADIUS;
      say(
        sitterMoved <= 1e-3 && occupied.highest <= 0.02 && occupied.closest >= side - RESOLVER_SLACK && occupied.closest <= side + 0.1 && occupied.held >= 0.25,
        `a seated child is furniture: the same walk at ${sitter.plan.name} on ${sitter.plan.seat} moves her ${(sitterMoved * 1000).toFixed(2)} mm (1 allowed), ` +
          `while the player, pushing head on, is held at the cushion's side for ${occupied.held.toFixed(2)} s (0.25 at least; once she slides off to one side is issue #1131 and not judged), ${occupied.closest.toFixed(2)} m from its middle (its ${cushionRadius.toFixed(2)} plus her ${PLAYER_RADIUS.toFixed(2)} = ${side.toFixed(2)}, ` +
          `less ${RESOLVER_SLACK} m of resolver slack), her feet ${occupied.highest.toFixed(3)} m up at most (0.02: never onto an occupied cushion; the CONTROL stepped onto the empty one to ${empty.highest.toFixed(3)})`,
      );
    }

    // Dismissed: up, off the cushion, back to her aisle.
    for (const kid of kids) {
      kid.body.endSeated();
      kid.driver.dismiss();
    }
    const offCushionAt = kids.map(() => Number.NaN);
    const strollingAt = kids.map(() => Number.NaN);
    let returnStep = 0;
    let returned = 0;
    const lastBack = kids.map((kid) => ({ x: kid.body.position.x, z: kid.body.position.z }));
    while (returned < DISMISS_SECONDS && !kids.every((kid) => kid.driver.mode === 'stroll')) {
      child.step();
      returned += CHILD_DT;
      kids.forEach((kid, i) => {
        returnStep = Math.max(returnStep, stepOf(kid, lastBack[i]!));
        lastBack[i] = { x: kid.body.position.x, z: kid.body.position.z };
        if (Number.isNaN(offCushionAt[i]) && seatDistance(kid) >= 1) offCushionAt[i] = returned;
        if (Number.isNaN(strollingAt[i]) && kid.driver.mode === 'stroll') strollingAt[i] = returned;
      });
    }
    say(
      kids.length > 0 && offCushionAt.every((at) => at <= 20) && kids.every((kid) => kid.driver.mode === 'stroll'),
      `dismissed, every child is a metre off her cushion within ${Math.max(...offCushionAt).toFixed(1)} s (${kids.map((kid, i) => `${kid.plan.name} ${offCushionAt[i]!.toFixed(1)} s`).join(', ')}; 20 allowed) ` +
        `and back to her stroll within ${returned.toFixed(1)} s (${kids.map((kid, i) => `${kid.plan.name} ${strollingAt[i]!.toFixed(1)} s`).join(', ')}; ${DISMISS_SECONDS} allowed); ` +
        `no step over ${returnStep.toFixed(3)} m on the way back (${(NPC_RADIUS * 2).toFixed(2)} allowed)`,
    );
    say(returnStep <= NPC_RADIUS * 2, `the way back was walked, never jumped: the longest step ${returnStep.toFixed(3)} m`);
    child.run(10);
    const backOnAisle = kids.map((kid, i) => offCircuit(i, kid.body.position.x, kid.body.position.z));
    say(
      kids.every((kid, i) => backOnAisle[i]! <= OFF_AISLE && feetOf(kid) <= 0.02),
      `ten seconds on, each is back on her own aisle: ${kids.map((kid, i) => `${kid.plan.name} ${backOnAisle[i]!.toFixed(2)} m off her circuit`).join(', ')} (${OFF_AISLE.toFixed(2)} allowed), feet on the floor`,
    );
  }

  // Every way a child walks, world metres — her circuit (the wrap included), her aisle and her
  // rug route, both ways — and how far off them she is: what a straight line nobody swept would show.
  const waysWorld = kids.map((kid) => {
    const segments: [LocalPoint, LocalPoint][] = [];
    const circuit = libraryKidCircuit(kid.plan).map(toWorld);
    for (let i = 0; i < circuit.length; i += 1) segments.push([circuit[i]!, circuit[(i + 1) % circuit.length]!]);
    const aisle = libraryKidAisle(kid.plan).map(toWorld);
    for (let i = 0; i + 1 < aisle.length; i += 1) segments.push([aisle[i]!, aisle[i + 1]!]);
    const rug = libraryKidRugRoute(kid.plan).map(toWorld);
    for (let i = 0; i + 1 < rug.length; i += 1) segments.push([rug[i]!, rug[i + 1]!]);
    return segments;
  });
  const offWays = (index: number): number => {
    const at = kids[index]!.body.position;
    let nearest = Infinity;
    for (const [a, b] of waysWorld[index]!) nearest = Math.min(nearest, segmentDistance(a, b, at));
    return nearest;
  };
  /**
   * Up against a solid by her own steering — away from her own cushion (whose
   * side her walk ends at, and which she stands up out of), and with no other
   * child within `SEPARATION` of her: a child the crowd's push-apart squeezes
   * against something as another walks past is the push-apart's doing
   * (`check:npc-separation`'s), counted apart as `squeezed`, not a lean.
   */
  const againstASolid = (kid: (typeof kids)[number]): boolean =>
    !kid.body.seated &&
    Math.hypot(kid.body.position.x - kid.driver.seat.x, kid.body.position.z - kid.driver.seat.z) > seatArrive + 0.2 &&
    !roomFor(physics, kid.body.position.x, kid.body.position.z, LIBRARY_FLOOR_Y, NPC_RADIUS + 0.01);
  const crowded = (kid: (typeof kids)[number]): boolean => kids.some((other) => other !== kid && other.body.position.distanceTo(kid.body.position) < SEPARATION);
  const pressed = (kid: (typeof kids)[number]): boolean => againstASolid(kid) && !crowded(kid);
  /**
   * One run of the crowd, measured: each child's frames up against a solid, the
   * longest run of them (a **lean**: pushing at something, where a brush past a
   * corner is a few frames), her furthest off her ways, and the longest step.
   */
  interface Watch {
    readonly pressedFrames: number[];
    /** Frames up against a solid with another child within SEPARATION of her — the push-apart's squeeze, reported. */
    readonly squeezed: number[];
    readonly lean: number[];
    readonly run: number[];
    readonly off: number[];
    step: number;
    /** The most her own body moved in one frame while watched: a push is centimetres in a frame, a creep down a cushion's rim under her feet a fortieth of a millimetre. */
    herStep: number;
    herLast: { x: number; z: number };
  }
  /** The longest a child may stay up against a solid: a second — a brush at a corner, never a lean. */
  const LEAN_FRAMES = Math.round(1 / CHILD_DT);
  /** The most a standing girl's body may move in one frame while children walk past her: a push is centimetres in a frame (a child resolved out of her is the width of her skin or more), a creep down a rounded rim a fortieth of a millimetre. */
  const HER_PUSH = 0.005;
  const watch = (): Watch => ({ pressedFrames: kids.map(() => 0), squeezed: kids.map(() => 0), lean: kids.map(() => 0), run: kids.map(() => 0), off: kids.map(() => 0), step: 0, herStep: 0, herLast: { x: child.player.position.x, z: child.player.position.z } });
  const stepWatched = (w: Watch, last: { x: number; z: number }[]): void => {
    child.step();
    w.herStep = Math.max(w.herStep, Math.hypot(child.player.position.x - w.herLast.x, child.player.position.z - w.herLast.z));
    w.herLast = { x: child.player.position.x, z: child.player.position.z };
    kids.forEach((kid, i) => {
      if (pressed(kid)) {
        w.pressedFrames[i] = w.pressedFrames[i]! + 1;
        w.run[i] = w.run[i]! + 1;
        w.lean[i] = Math.max(w.lean[i]!, w.run[i]!);
      } else {
        w.run[i] = 0;
        if (againstASolid(kid)) w.squeezed[i] = w.squeezed[i]! + 1;
      }
      w.off[i] = Math.max(w.off[i]!, offWays(i));
      w.step = Math.max(w.step, stepOf(kid, last[i]!));
      last[i] = { x: kid.body.position.x, z: kid.body.position.z };
    });
  };
  const lastOf = (): { x: number; z: number }[] => kids.map((kid) => ({ x: kid.body.position.x, z: kid.body.position.z }));
  const eachKid = (values: readonly number[], fmt: (value: number) => string): string => kids.map((kid, i) => `${kid.plan.name} ${fmt(values[i]!)}`).join(', ');
  const allStrolling = (): boolean => kids.every((kid) => kid.driver.mode === 'stroll');
  /**
   * Steps until every child strolls again, at most `seconds`, **and then `after`
   * seconds more** — where a child sent off from the wrong place would walk her
   * unswept line — measured into `w`.
   */
  const untilStrolling = (w: Watch, seconds: number, after = 0): number => {
    const last = lastOf();
    let t = 0;
    while (t < seconds && !allStrolling()) {
      stepWatched(w, last);
      t += CHILD_DT;
    }
    for (let i = 0; i < Math.round(after / CHILD_DT); i += 1) stepWatched(w, last);
    return t;
  };
  /** How long a child is watched once she strolls again: her stroll's first leg and some. */
  const STROLL_WATCH = 10;

  // 8. The gathering with her standing still where a child at story time is most likely to stand
  //    (the review of Step 8): the central aisle's end, the door to the story rug (central[5]), and
  //    the junction both Juno's and Lark's ways pass (central[4]); the desk's front is the CONTROL.
  //    A player standing still is furniture to the crowd (PR #722, `Player.isStandingStill`): a
  //    child goes round her or waits, and never shoves her. A point of a child's way the player
  //    stands on is passed as near as she lets her come (`heldByStillPlayer`).
  {
    // `wayRound`: a way round her exists, so every child must arrive; where none does (she stands in the
    // one gap a child's way has, between the west story armchair and the cushions, or between the
    // stacks and the rug), the child held off settles and listens from there within seconds.
    const stillSpots = [
      { what: "the desk's front (CONTROL)", at: { x: desk.x, z: desk.z }, wayRound: true },
      { what: "the central aisle's end, the door to the story rug (central[5])", at: aisleNode('central', 5), wayRound: true },
      { what: "the junction Juno's and Lark's ways both pass (central[4])", at: aisleNode('central', 4), wayRound: true },
      { what: 'the gap between the west story armchair and cushion 4, on Juno\'s way', at: { x: 1.4, z: -9.5 }, wayRound: false },
      { what: 'the gap between the stacks and cushion 2, on Lark\'s way', at: { x: 3.0, z: -6.4 }, wayRound: false },
    ];
    const results: {
      what: string;
      wayRound: boolean;
      stood: LocalPoint;
      times: number[];
      settled: number[];
      gaveUp: string[];
      playerMoved: number;
      w: Watch;
      back: boolean;
      wBack: Watch;
    }[] = [];
    for (const spot of stillSpots) {
      child.stand(spot.at.x, spot.at.z, 180);
      child.run(0.5);
      const where = child.player.position.clone();
      const stood = child.room();
      for (const kid of kids) kid.driver.summon();
      const times = kids.map(() => Number.NaN);
      const settled = kids.map(() => Number.NaN);
      const w = watch();
      const last = lastOf();
      let elapsed = 0;
      let shoved = false;
      while (elapsed < GATHER_SECONDS && !kids.every((kid) => kid.driver.arrived || kid.driver.gaveUp)) {
        stepWatched(w, last);
        elapsed += CHILD_DT;
        if (!shoved && elapsed > 2 && mutating('shove-her')) {
          // A child's shove, as the clause is for: 2 cm in one frame.
          shoved = true;
          (child.player as unknown as { body: CharacterBody }).body.place(child.player.position.x + 0.02, child.player.position.y, child.player.position.z);
          note('SHOVED HER 2 cm in one frame on purpose — this run must go red: she was never shoved');
        }
        kids.forEach((kid, i) => {
          if (Number.isNaN(times[i]) && kid.driver.arrived) times[i] = elapsed;
          if (Number.isNaN(settled[i]) && (kid.driver.arrived || kid.driver.gaveUp)) settled[i] = elapsed;
        });
      }
      const gaveUp = kids.filter((kid) => !kid.driver.arrived).map((kid) => `${kid.plan.name} (${kid.driver.mode} at ${label({ x: kid.body.position.x - OX, z: kid.body.position.z - OZ })})`);
      const playerMoved = Math.hypot(child.player.position.x - where.x, child.player.position.z - where.z);
      // And dismissed with her still standing there: the way back passes her too.
      for (const kid of kids) kid.driver.dismiss();
      const wBack = watch();
      untilStrolling(wBack, DISMISS_SECONDS, STROLL_WATCH);
      results.push({ what: spot.what, wayRound: spot.wayRound, stood, times, settled, gaveUp, playerMoved, w, back: allStrolling(), wBack });
    }
    child.stand(desk.x, desk.z, desk.facing);
    const control = results[0]!;
    const bound = Math.max(...control.times) + 6;
    for (const result of results) {
      const isControl = result === control;
      if (result.wayRound) {
        say(
          result.gaveUp.length === 0 && result.times.every((time) => time <= (isControl ? GATHER_SECONDS : bound)) && result.w.herStep <= HER_PUSH && result.back,
          `summoned with her standing still at ${result.what}, stood at ${label(result.stood)}: every child reaches her cushion's edge — ` +
            `${eachKid(result.times, (time) => (Number.isNaN(time) ? 'NEVER' : `${time.toFixed(1)} s`))} ` +
            `(${isControl ? `${GATHER_SECONDS} s allowed` : `${bound.toFixed(1)} s allowed: the control's slowest and 6 s to go round her`}); gave up: ${result.gaveUp.join(', ') || 'none'}; ` +
            `she was never shoved (at most ${(result.w.herStep * 1000).toFixed(2)} mm in a frame, ${HER_PUSH * 1000} allowed; ${result.playerMoved.toFixed(3)} m over the whole summons${result.playerMoved > 0.01 && result.w.herStep <= HER_PUSH ? ' — her own creep down the rim of the cushion she stands on, a fortieth of a millimetre a frame, not a push' : ''}); back strolling after: ${result.back}`,
        );
      } else {
        // No way round her: the child held off settles, listening from where she is, and story time is not held up.
        say(
          result.gaveUp.length >= 1 && result.settled.every((time) => time <= bound) && result.w.herStep <= HER_PUSH && result.back,
          `summoned with her standing still in ${result.what}, stood at ${label(result.stood)}, where no way round her exists: ` +
            `every child is at her cushion or listening from where she was held, within ${Math.max(...result.settled).toFixed(1)} s ` +
            `(${eachKid(result.settled, (time) => (Number.isNaN(time) ? 'NEVER' : `${time.toFixed(1)} s`))}; ${bound.toFixed(1)} s allowed — the leg's own ${KID_LEG_TIMEOUT} s would hold the story up); ` +
            `listening where she was held: ${result.gaveUp.join(', ') || 'nobody — so this spot asserts nothing about a child with no way round'}; she was never shoved (at most ${(result.w.herStep * 1000).toFixed(2)} mm in a frame, ${HER_PUSH * 1000} allowed; ${result.playerMoved.toFixed(3)} m over the whole summons)`,
        );
      }
      say(
        result.w.lean.every((frames) => frames <= LEAN_FRAMES) && result.w.step <= NPC_RADIUS * 2,
        `  and on the way nobody leant on the furniture: the longest any stayed up against a solid ${eachKid(result.w.lean, (frames) => `${frames}`)} frame(s) ` +
          `(${LEAN_FRAMES} allowed: a brush, never a lean; in all ${eachKid(result.w.pressedFrames, (frames) => `${frames}`)}); ` +
          `furthest off her ways ${eachKid(result.w.off, (off) => `${off.toFixed(2)} m`)}${isControl || !result.wayRound ? '' : ' (a way round her)'}; longest step ${result.w.step.toFixed(3)} m`,
      );
      say(
        result.back && result.wBack.lean.every((frames) => frames <= LEAN_FRAMES) && result.wBack.step <= NPC_RADIUS * 2,
        `  dismissed with her still standing there, every child walks back past her to her stroll (${result.back}, watched ${STROLL_WATCH} s more): ` +
          `the longest any stayed up against a solid ${eachKid(result.wBack.lean, (frames) => `${frames}`)} frame(s) (${LEAN_FRAMES} allowed; ` +
          `squeezed there by a child passing ${eachKid(result.wBack.squeezed, (frames) => `${frames}`)} frame(s), the push-apart's); ` +
          `furthest off her ways ${eachKid(result.wBack.off, (off) => `${off.toFixed(2)} m`)}; longest step ${result.wBack.step.toFixed(3)} m`,
      );
    }
  }

  // 9. Story time abandoned (`storyTime.abort`, she leaves the library): every child is dismissed,
  //    whatever she is doing — mid-walk to the rug, or waiting at her cushion; and dismissed again
  //    while already on her way back (the review of Step 8: a second dismissal turned the way back
  //    round, into the west story armchair and the stacks). CONTROL: dismissed once.
  {
    const runs: { what: string; w: Watch; strolling: boolean; secondModes: string }[] = [];
    // (a) Mid-walk: 2.5 s into the summons, dismissed once.
    for (const kid of kids) kid.driver.summon();
    child.run(2.5);
    const midModes = kids.map((kid) => kid.driver.mode).join('/');
    for (const kid of kids) kid.driver.dismiss();
    const wMid = watch();
    untilStrolling(wMid, 30, STROLL_WATCH);
    runs.push({ what: `dismissed mid-walk (modes ${midModes})`, w: wMid, strolling: allStrolling(), secondModes: '' });
    // (b) CONTROL: at her cushion's edge, dismissed once.
    // (c) At her cushion's edge, dismissed, and dismissed again 2 s into the way back.
    for (const twice of [false, true]) {
      for (const kid of kids) kid.driver.summon();
      let t = 0;
      while (t < GATHER_SECONDS && !kids.every((kid) => kid.driver.arrived || kid.driver.gaveUp)) {
        child.step();
        t += CHILD_DT;
      }
      for (const kid of kids) kid.driver.dismiss();
      const w = watch();
      let secondModes = '';
      if (twice) {
        const last = lastOf();
        for (let i = 0; i < Math.round(2 / CHILD_DT); i += 1) stepWatched(w, last);
        secondModes = kids.map((kid) => kid.driver.mode).join('/');
        for (const kid of kids) kid.driver.dismiss();
      }
      untilStrolling(w, 30, STROLL_WATCH);
      runs.push({ what: twice ? 'dismissed at her cushion, and again 2 s into the way back' : 'CONTROL: dismissed once at her cushion', w, strolling: allStrolling(), secondModes });
    }
    // (d) Summoned again while on the way back (a story called as the last one's children walk off):
    //     she turns round along her declared way and comes back to her cushion.
    {
      for (const kid of kids) kid.driver.summon();
      let t = 0;
      while (t < GATHER_SECONDS && !kids.every((kid) => kid.driver.arrived || kid.driver.gaveUp)) {
        child.step();
        t += CHILD_DT;
      }
      for (const kid of kids) kid.driver.dismiss();
      child.run(2);
      const modes = kids.map((kid) => kid.driver.mode).join('/');
      for (const kid of kids) kid.driver.summon();
      const w = watch();
      const last = lastOf();
      let back = 0;
      while (back < GATHER_SECONDS && !kids.every((kid) => kid.driver.arrived || kid.driver.gaveUp)) {
        stepWatched(w, last);
        back += CHILD_DT;
      }
      const arrived = kids.filter((kid) => kid.driver.arrived).length;
      say(
        modes === kids.map(() => 'returning').join('/') && arrived === kids.length && w.lean.every((frames) => frames <= LEAN_FRAMES) && w.off.every((off) => off <= OFF_AISLE),
        `summoned again 2 s into the way back (found ${modes}), every child turns round along her way and is back at her cushion's edge in ${back.toFixed(1)} s ` +
          `(${arrived} of ${kids.length}); the longest any stayed up against a solid ${eachKid(w.lean, (frames) => `${frames}`)} frame(s); ` +
          `furthest off her ways ${eachKid(w.off, (off) => `${off.toFixed(2)} m`)} (${OFF_AISLE.toFixed(2)} allowed)`,
      );
      for (const kid of kids) kid.driver.dismiss();
      untilStrolling(watch(), 30);
    }
    for (const run of runs) {
      say(
        run.strolling && run.w.lean.every((frames) => frames <= LEAN_FRAMES) && run.w.off.every((off) => off <= OFF_AISLE) && run.w.step <= NPC_RADIUS * 2,
        `${run.what}${run.secondModes ? ` (the second dismissal found them ${run.secondModes})` : ''}: every child back to her stroll (${run.strolling}), watched ${STROLL_WATCH} s more; ` +
          `the longest any stayed up against a solid ${eachKid(run.w.lean, (frames) => `${frames}`)} frame(s) (${LEAN_FRAMES} allowed; in all ${eachKid(run.w.pressedFrames, (frames) => `${frames}`)}); ` +
          `furthest off her ways ${eachKid(run.w.off, (off) => `${off.toFixed(2)} m`)} (${OFF_AISLE.toFixed(2)} allowed); longest step ${run.w.step.toFixed(3)} m`,
      );
    }
  }

  // 10. A way back held up past the leg's timeout: a disc on a point of Juno's way back for longer than
  //     KID_LEG_TIMEOUT, then taken away. She waits her turn on her declared way and goes on when it
  //     clears — never a straight line from wherever she gave up (the review of Step 8: from 9 of 11
  //     declared points, that line ran into furniture).
  {
    const juno = kids.findIndex((kid) => kid.plan.name === 'Juno');
    const kid = kids[juno]!;
    const held = kid.plan.toSeat[1]!;
    for (const each of kids) each.driver.summon();
    let t = 0;
    while (t < GATHER_SECONDS && !kids.every((each) => each.driver.arrived || each.driver.gaveUp)) {
      child.step();
      t += CHILD_DT;
    }
    const HOLD = 0.5;
    const disc = blockDisc(OX + held.x, OZ + held.z, HOLD, 'KIDS hold');
    note(`KIDS: a ${HOLD} m disc dropped on Juno's way back at ${label(held)} for ${(KID_LEG_TIMEOUT + 5).toFixed(0)} s, then taken away`);
    for (const each of kids) each.driver.dismiss();
    /** Up against a solid other than the disc dropped in her way. */
    const leaning = (): boolean => pressed(kid) && Math.hypot(kid.body.position.x - (OX + held.x), kid.body.position.z - (OZ + held.z)) > HOLD + NPC_RADIUS + 0.02;
    let lean = 0;
    let run = 0;
    let offWhileHeld = 0;
    let modeAtTimeout = '';
    for (let i = 0; i < Math.round((KID_LEG_TIMEOUT + 5) / CHILD_DT); i += 1) {
      child.step();
      run = leaning() ? run + 1 : 0;
      lean = Math.max(lean, run);
      offWhileHeld = Math.max(offWhileHeld, offWays(juno));
      if (i === Math.round((KID_LEG_TIMEOUT + 1) / CHILD_DT)) modeAtTimeout = kid.driver.mode;
    }
    unblock(disc);
    const offAtRemoval = offWays(juno);
    const after = watch();
    untilStrolling(after, 30);
    child.run(5);
    const backOn = offCircuit(juno, kid.body.position.x, kid.body.position.z);
    say(
      modeAtTimeout === 'returning' && offWhileHeld <= HOLD + NPC_RADIUS + OFF_AISLE && lean <= LEAN_FRAMES,
      `held up on her way back past the leg's ${KID_LEG_TIMEOUT} s, Juno waits on her way: a second past the timeout she is still '${modeAtTimeout}' (never a stroll from where she gave up), ` +
        `at most ${offWhileHeld.toFixed(2)} m off her ways (the disc's ${HOLD}, her ${NPC_RADIUS} and ${OFF_AISLE.toFixed(2)} allowed), ` +
        `up against anything but the disc for ${lean} frame(s) at most (${LEAN_FRAMES} allowed)`,
    );
    say(
      after.lean[juno]! <= LEAN_FRAMES && after.off[juno]! <= HOLD + NPC_RADIUS + OFF_AISLE && allStrolling() && backOn <= OFF_AISLE,
      `  the disc taken away, she walks on along her way: at most ${after.off[juno]!.toFixed(2)} m off it (${offAtRemoval.toFixed(2)} where the disc held her; ` +
        `${(HOLD + NPC_RADIUS + OFF_AISLE).toFixed(2)} allowed — the sidestep she was using to get past it carries her a little way on before it lets go), ` +
        `up against a solid ${after.lean[juno]} frame(s) at most, strolling again (${allStrolling()}), ${backOn.toFixed(2)} m off her circuit five seconds on`,
    );
  }

  note(
    `KIDS: ${kids.length} children, seeds 0x${LIBRARY_KID_SEED.toString(16)} + i·${LIBRARY_KID_SEED_STRIDE}; ${legs.length} legs swept at ${SWEEP_STEP} m with a ${SWEEP_RADIUS.toFixed(2)} m body; ` +
      `the walk to a seat ends ${seatArrive.toFixed(2)} m from its middle (cushion ${cushionRadius.toFixed(2)} + NPC_RADIUS ${NPC_RADIUS} + slack) and the sit is a snap of that; ` +
      `stroll pace ${GUEST_PACE}, summons pace ${KID_SUMMON_PACE}, route arrive ${KID_ROUTE_ARRIVE}, leg timeout ${KID_LEG_TIMEOUT} s; ${child.frames} frames stepped so far`,
  );
}

// ── Story time (#718, plan Step 9): STORY, FLIGHT, the clock and the abort. ──

/**
 * **STORY** (#718, plan Step 9) — the real child, three pets at her heels,
 * walks onto her story cushion and sits; story time is asked for
 * (`requestStoryTime`, the `/library?story=now` road); then the room, every
 * frame, until the story is over and the owl is home:
 *
 * - **the vacuity guard**: the story reaches `'reading'`, or this says it
 *   asserts nothing;
 * - **the children**: all three seated on their own cushions within
 *   `GATHER_TIMEOUT` of the call, each on its middle, hips on the cushion and
 *   soles on the floor (`seatedPose.mts`); no child's own step in any frame
 *   over `NPC_RADIUS`·2 — the hop onto the cushion and off it included, so a
 *   sit is never a metre's snap; none moving more than 0.05 while the story
 *   is read;
 * - **the owl**: perched within 0.1 of `owlPerch()`, her desk spot clear while
 *   she is away, **solid on the chair** (the top over her perch is her head
 *   while she sits there, and the seat's again once she has gone — browser QA
 *   round 1: the child stood inside her on the seat), and **as drawn on the
 *   chair, no point a child standing on clear floor can touch beyond her
 *   solids** (the reason she sits `OWL_PERCH_BACK` into it); her two flights
 *   each `OWL_FLIGHT_SECONDS` long, with nobody in her way to wait for;
 * - **her bubble** (plan Step 9: "the bubble follows her"): on every frame she
 *   speaks — the call at her desk, the story on the chair — its tail is over
 *   her head, read off the bubble (`worldAnchor`) against the live owl, and
 *   **never a word on the wing** (she calls first and then flies, so her bubble
 *   never hides her flight: browser QA round 1); the
 *   label manager (`world.labels.resolve`, every frame here, as `Game` runs
 *   it) draws it on every frame she reads aloud, so the child on her cushion
 *   can read the story; and, seen from that cushion, the room's furniture
 *   cannot cut it (it is drawn over the scenery);
 * - **the words**: the title line, every page of the book, both ending lines;
 * - **her pets** (Jim, 19 Oct 2026): a cushion is a seat, not a ride — all
 *   three out at her heels the whole story, none in a seat beside her
 *   (`check:exits`' 4c never asks the cushion: its exit loop gets her up
 *   first);
 * - **the card**: Story listener, which she did not have before (the control);
 * - **afterwards**: every child up and a metre off her cushion within 20 s of
 *   the last word, the owl home within 10 s, her middle unreachable again;
 *   story time idle with one more story told and its clock at `STORY_EVERY`.
 *
 * Then **FLIGHT** (the path over the stacks, both ways, and the live owl on
 * it), **CLOCK** (with the clock let go, the next story is called
 * `STORY_EVERY` after the last one's landing and reads a different book; a
 * fresh visit's first, `STORY_FIRST_AFTER` in) and **ABORT** (she leaves by
 * the door mid-story: nobody left sitting, the owl home and solid, quiet, the
 * clock restarted). The story clock is held from the real child's first
 * clause until CLOCK lets it go, so nothing else is timed by it.
 *
 * Proved red by `LIBRARY_CHECK_MUTATE=no-story` (the vacuity guard),
 * `block-cushion` (a 0.9 m disc on cushion 4: "every child seated" goes red
 * while the story still reads), and by hand (the handoff): the cruise under
 * the stacks (FLIGHT), the perch on the seat centre (the owl as drawn), the
 * bubble left where she was (`LibraryOwl.update` without `anchorBubble`: the
 * bubble clauses), the bubble depth-tested (no `overScenery`).
 */
/** What the live owl's flights measured against `owlFlightPose` — STORY flies them, FLIGHT reports them. */
const liveFlight = { frames: 0, worst: 0, flights: 0, waited: 0 };
/** The book STORY's story read to its end — CLOCK's next story must be another. */
let storyHeard: LibraryBook | null = null;

/**
 * **How far the owl's bubble's tail is from over her head, now** — read off the
 * bubble (`SpeechBubble.worldAnchor`: where its tail points, in the world)
 * against the live owl: her root (room-local), `OWL_BUBBLE_OVER_HEAD` over her
 * measured height, taken into the world through the room. Zero while the
 * bubble follows her; a bubble left anchored where she was reads the distance
 * she has flown since.
 */
function owlBubbleOffHerHead(): number {
  const owl = library.owl;
  const over = new Vector3(owl.feet.x, owl.feet.y + owl.handle.height + OWL_BUBBLE_OVER_HEAD, owl.feet.z);
  library.roomRoot.updateWorldMatrix(true, false);
  return owl.bubble.worldAnchor().distanceTo(library.roomRoot.localToWorld(over));
}

/**
 * **How much of the owl's bubble the room stands in front of, from the game's camera** — a grid of 9 × 5
 * points over its painted pill and tail (`contentBox`, laid out on the camera's own axes exactly as
 * `LabelManager.measureSprite` lays out its corners), each asked of a ray from the camera: does an opaque,
 * drawn mesh of the reading room or its children (never the owl herself, never a stack faded for the
 * camera) stand nearer than the point? A depth-tested bubble is cut wherever one does; a bubble drawn over
 * the scenery (`depthTest` off) is not. Measured, not assumed: the story chair is backed onto the bookcase
 * wall, and headless Chrome showed a depth-tested bubble there losing its right side ("A day in the pa…").
 */
function owlBubbleBehindTheRoom(): { points: number; behind: number; first: string; depthTested: boolean; offHerHead: number; drawn: boolean } {
  const sprite = library.owl.bubble.sprite;
  const box = library.owl.bubble.contentBox;
  sprite.updateWorldMatrix(true, false);
  const e = sprite.matrixWorld.elements;
  const scaleX = Math.hypot(e[0]!, e[1]!, e[2]!);
  const scaleY = Math.hypot(e[4]!, e[5]!, e[6]!);
  const centre = new Vector3().setFromMatrixPosition(sprite.matrixWorld);
  const lens = camera.camera;
  lens.updateMatrixWorld();
  const c = lens.matrixWorld.elements;
  const right = new Vector3(c[0]!, c[1]!, c[2]!).normalize();
  const up = new Vector3(c[4]!, c[5]!, c[6]!).normalize();
  const eye = new Vector3().setFromMatrixPosition(lens.matrixWorld);
  const opaque = (material: Material): boolean => material.visible && material.depthWrite && (!material.transparent || material.opacity >= 0.999);
  const drawn = (node: Object3D): boolean => {
    for (let at: Object3D | null = node; at; at = at.parent) if (!at.visible) return false;
    return true;
  };
  const owlRoot = library.owl.handle.root;
  const meshes: Mesh[] = [];
  for (const root of [library.roomRoot, library.kidsRoot]) {
    root.traverse((node) => {
      if (!(node instanceof Mesh) || !drawn(node)) return;
      for (let at: Object3D | null = node; at; at = at.parent) if (at === owlRoot) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      if (materials.some(opaque)) meshes.push(node);
    });
  }
  const ray = new Raycaster();
  let points = 0;
  let behind = 0;
  let first = '';
  for (let i = 0; i <= 8; i += 1) {
    for (let j = 0; j <= 4; j += 1) {
      const fx = box.x0 + (box.x1 - box.x0) * (0.05 + 0.9 * (i / 8));
      const fy = box.y0 + (box.y1 - box.y0) * (0.05 + 0.9 * (j / 4));
      const point = centre
        .clone()
        .addScaledVector(right, (fx - sprite.center.x) * scaleX)
        .addScaledVector(up, (1 - fy - sprite.center.y) * scaleY);
      const towards = point.clone().sub(eye);
      const distance = towards.length();
      ray.set(eye, towards.normalize());
      ray.far = distance;
      points += 1;
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit) continue;
      behind += 1;
      if (!first) {
        const what = hit.object.name || hit.object.parent?.name || hit.object.type;
        first = `(${(point.x - OX).toFixed(2)}, ${(point.y - LIBRARY_FLOOR_Y).toFixed(2)} up, ${(point.z - OZ).toFixed(2)}) behind '${what}', which stands ${(distance - hit.distance).toFixed(2)} m nearer the camera`; // flat-ok: room-local, the reading room's own flat space
      }
    }
  }
  // Which bubble was measured: hers, over her head and drawn — never a stale sprite left somewhere else.
  return { points, behind, first, depthTested: sprite.material.depthTest, offHerHead: owlBubbleOffHerHead(), drawn: sprite.visible };
}
console.log("\nEAST WALL — the wall between the reading room and the older readers' room is drawn only while she is in the second:");
{
  const wall = library.roomRoot.getObjectByName('library.eastWall');
  const drawnFrom = (x: number, z: number): boolean => {
    child.stand(x, z, 180);
    child.run(1);
    if (wall && mutating('east-wall-stays')) wall.visible = true;
    return wall?.visible === true;
  };
  const fromReading = drawnFrom(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z);
  const fromOlder = drawnFrom((LIBRARY_OLDER_INNER.west + LIBRARY_OLDER_INNER.east) / 2, LIBRARY_OLDER_DOOR_Z);
  say(wall !== undefined && !fromReading && fromOlder, `the wall is ${fromReading ? 'DRAWN' : 'not drawn'} while she is at the desk (the camera looks in over it), and ${fromOlder ? 'drawn' : 'NOT drawn'} while she is in the older readers' room`);
}
console.log("\nSHELF WALK — the real child walks the older readers' shelves stand to stand, both ways, in one session, and presses E at every stand; taps a neighbour's book; sways midway between two stands (QA, PR #734):");
{
  const player = child.player;
  const input = child.input;
  /**
   * The six chapter books in the older readers' room, in shelf order, and their stands (room-local). Read off
   * `SHELF_BOOKS`, the pairing the game itself builds the shelf from — never typed here.
   */
  const shelf = SHELF_BOOKS.filter((entry) => entry.book.kind === 'chapter').map((entry) => ({
    id: entry.book.id,
    zoneId: shelfBookZoneId(entry.book.id),
    x: entry.slot.stand.x,
    z: entry.slot.stand.z,
    facing: entry.slot.stand.facing,
  }));
  /**
   * Standing ON a stand, to the readout's precision: QA stopped on each by the F3 readout, which reads
   * to 0.1 m, so within 5 cm. The walk's own stop is held to it below — a stop further off is the
   * instrument failing, and says so, never a pass.
   */
  const ON_STAND = 0.05;
  /** How far she may coast once the stick is let go near a spot: the light touch below is solved from it. */
  const COAST = 0.05;
  const touch = Math.min(1, Math.sqrt(2 * PLAYER_DECELERATION * COAST) / PLAYER_MAX_SPEED);

  // The mutations this clause arms: each puts back one half of the rule it measures, in the check only.
  const innards = Selection.prototype as unknown as Record<string, unknown>;
  const restore: (() => void)[] = [];
  const patch = (name: string, value: unknown): void => {
    const before = innards[name];
    if (typeof before !== 'function') throw new Error(`SHELF WALK: Selection has no '${name}' to mutate — this run would assert nothing`);
    innards[name] = value;
    restore.push(() => {
      innards[name] = before;
    });
  };
  if (mutating('fixed-hysteresis')) {
    patch('hysteresisBand', () => 0.6);
    note('MUTATED Selection.hysteresisBand to a fixed 0.6 m whatever the gap (the rule before PR #734): the arrivals must go red — every one from the aisle; a straight walk stops on an exact tie at 0.6 m, so some of those pass by rounding');
  }
  if (mutating('no-hysteresis')) {
    patch('hysteresisBand', () => 0);
    note('MUTATED Selection.hysteresisBand to 0 (no hysteresis at all): the sway midway between two stands must go red');
  }
  if (mutating('tap-loses')) {
    patch('tapOutlives', () => false);
    note('MUTATED Selection.tapOutlives to false (a tap dropped whenever proximity holds anything else, the rule before PR #734): the taps must go red');
  }

  // The selection, wired as `Game` wires it: the world's zones, blocked while a book is open
  // (`Game.selectionBlocked` asks `bookReader.isOpen`); she walks herself, so no navigator.
  let readerOpen = false;
  const opened: string[] = [];
  library.attachBookReader({
    open: (bookId) => {
      opened.push(bookId);
      readerOpen = true;
      return true;
    },
    isOpen: () => readerOpen,
  });
  const canvas = { dataset: {} } as unknown as HTMLCanvasElement;
  const selection = new Selection(player, camera, canvas, {
    zones: () => world.interactZones(),
    blocked: () => readerOpen,
    walkTo: () => {},
    walking: () => false,
    flash: () => {},
  });
  // E reaches the selection the one way the game's E does: the key's own listener on the InputSystem,
  // `takeInteractPress`, `InteractRouter`, `Selection.handleInteractPress`.
  const router = new InteractRouter([], selection);
  const listeners = new Map<string, (event: unknown) => void>();
  const keyTarget = {
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    removeEventListener: (type: string) => listeners.delete(type),
  };
  input.attach(keyTarget as unknown as Window);
  const pressE = (): void => {
    listeners.get('keydown')?.({ code: 'KeyE', key: 'e', repeat: false, target: null, preventDefault() {} });
    listeners.get('keyup')?.({ code: 'KeyE', key: 'e', target: null });
  };
  const context = { dt: CHILD_DT, elapsed: 0, input, playerPosition: player.position, cameraForward: camera.forward, frame: 0 } as unknown as FrameContext;
  /** One frame: the child's (input, player, camera, library, crowd), then `Game`'s order after them — the selection, then E's router. */
  const frame = (steer?: Steer): void => {
    child.step(steer);
    context.frame = child.frames;
    context.elapsed = child.frames * CHILD_DT;
    selection.update(context);
    router.update(context);
  };
  const run = (seconds: number, steer?: Steer): void => {
    for (let i = 0; i < Math.round(seconds / CHILD_DT); i += 1) frame(steer);
  };
  /** Walk her on the stick onto room-local (x, z) and let her come to rest: full tilt from afar, then the light touch. */
  const walkTo = (x: number, z: number): void => {
    for (let i = 0; i < Math.round(8 / CHILD_DT); i += 1) {
      const here = child.room();
      const left = Math.hypot(x - here.x, z - here.z);
      if (left <= COAST) break;
      frame(child.towards(x - here.x, z - here.z, false, left > 1.6 ? 1 : touch));
    }
    run(0.6);
  };
  const where = (): string => `(${child.room().x.toFixed(2)}, ${child.room().z.toFixed(2)})`;
  const offStand = (stand: { readonly x: number; readonly z: number }): number => Math.hypot(child.room().x - stand.x, child.room().z - stand.z);
  /** E on the stand she is standing on: what was selected, and what opened — then the book closed, as the reader's ✕ closes it. */
  const pressHere = (): { selected: string; opened: string | null } => {
    const selected = selection.selected?.id ?? 'nothing';
    const before = opened.length;
    pressE();
    frame();
    const got = opened.length > before ? opened[opened.length - 1]! : null;
    run(0.3);
    readerOpen = false;
    run(0.3);
    return { selected, opened: got };
  };
  const results: { what: string; ok: boolean }[] = [];
  const arrive = (how: string, stand: (typeof shelf)[number]): void => {
    const off = offStand(stand);
    const at = where();
    const { selected, opened: got } = pressHere();
    const ok = off <= ON_STAND && selected === stand.zoneId && got === stand.id;
    results.push({ what: `${how}: '${stand.id}'`, ok });
    say(
      ok,
      `${how}, onto '${stand.id}''s stand (${stand.x.toFixed(2)}, ${stand.z.toFixed(2)}): stopped at ${at}, ${off.toFixed(3)} m off it (${ON_STAND} allowed); ` +
        `selected '${selected}', and E opened ${got === null ? 'NOTHING' : `'${got}'`}${got === stand.id ? '' : ` — WRONG, wanted '${stand.id}'`}`,
    );
  };

  // The geometry this clause is proved against, read off the built shelf and the selection itself.
  const zoneOf = (id: string): InteractZone | undefined => world.interactZones().find((zone) => zone.id === id);
  /** The selection's own band between two zones, or null where this build's Selection has none (the rule before PR #734: a fixed 0.6 m). */
  const band = (a: string, b: string): number | null => {
    const one = zoneOf(a);
    const two = zoneOf(b);
    const ask = (selection as unknown as { hysteresisBand?: (x: InteractZone, y: InteractZone) => number }).hysteresisBand;
    return one && two && typeof ask === 'function' ? ask.call(selection, one, two) : null;
  };
  const bandText = (value: number | null): string => (value === null ? 'none (no hysteresisBand: a fixed 0.6 m)' : `${value.toFixed(3)} m`);
  const { PARK_SEED_ASKED, PARK_RESTART } = await import('../src/world/parkManifest.ts');
  const gaps = shelf.slice(1).map((stand, i) => Math.hypot(stand.x - shelf[i]!.x, stand.z - shelf[i]!.z));
  note(
    `SHELF WALK geometry: seed ${PARK_SEED_ASKED} restart ${PARK_RESTART}, the reading room at (${OX}, ${OZ}); the chapter books' stands, room-local, facing ${shelf[0]?.facing}: ` +
      shelf.map((stand) => `${stand.id} (${stand.x.toFixed(2)}, ${stand.z.toFixed(2)})`).join(', ') +
      `; gaps ${gaps.map((gap) => gap.toFixed(3)).join(', ')} m; the selection's band between neighbours ` +
      shelf.slice(1).map((stand, i) => bandText(band(shelf[i]!.zoneId, stand.zoneId))).join(', ') +
      `; stand radius ${zoneOf(shelf[0]!.zoneId) ? standRadiusOf(zoneOf(shelf[0]!.zoneId)!) : '?'} m; the stick's light touch ${touch.toFixed(3)} (coast ${COAST} m)`,
  );
  say(shelf.length === 6 && shelf.every((stand) => zoneOf(stand.zoneId) !== undefined), `six chapter books on the older readers' shelves, each with a Read zone (${shelf.length} found)`);

  // 1. North, on foot: onto the first stand (the PR's own link stands her there), then walked to each next one.
  const first = shelf[0]!;
  child.stand(first.x, first.z, first.facing);
  run(0.6);
  arrive('stood on the first stand, as /library?at= does', first);
  for (let i = 1; i < shelf.length; i += 1) {
    walkTo(shelf[i]!.x, shelf[i]!.z);
    arrive(`walked north from '${shelf[i - 1]!.id}'`, shelf[i]!);
  }
  // 2. South, on foot, all the way back.
  for (let i = shelf.length - 2; i >= 0; i -= 1) {
    walkTo(shelf[i]!.x, shelf[i]!.z);
    arrive(`walked south from '${shelf[i + 1]!.id}'`, shelf[i]!);
  }
  // 3. From the room: out from the stand she is at into the aisle, then onto the next stand along.
  const aisleOut = 1.5;
  for (let i = 1; i < shelf.length; i += 1) {
    const from = shelf[i - 1]!;
    const facing = (from.facing * Math.PI) / 180;
    const out = { x: from.x - Math.sin(facing) * aisleOut, z: from.z - Math.cos(facing) * aisleOut };
    const outClear = roomFor(physics, OX + out.x, OZ + out.z, LIBRARY_FLOOR_Y);
    walkTo(out.x, out.z);
    const heldOut = selection.selected?.id ?? 'nothing';
    walkTo(shelf[i]!.x, shelf[i]!.z);
    arrive(`from the aisle at (${out.x.toFixed(2)}, ${out.z.toFixed(2)}) (clear floor: ${outClear}; held there: '${heldOut}')`, shelf[i]!);
  }
  // 4. The deep links one after another: stood on the stand before (the save's spot), then on this one.
  for (let i = 1; i < shelf.length; i += 1) {
    const before = shelf[i - 1]!;
    child.stand(before.x, before.z, before.facing);
    run(0.6);
    const heldBefore = selection.selected?.id ?? 'nothing';
    child.stand(shelf[i]!.x, shelf[i]!.z, shelf[i]!.facing);
    run(0.6);
    arrive(`stood on it straight from '${before.id}''s stand, as the next /library?at= link does (held before: '${heldBefore}')`, shelf[i]!);
  }

  const walked = results.filter((result) => result.ok).length;
  say(walked === results.length, `${walked} of ${results.length} arrivals on a stand — on foot both ways, from the aisle, and by link after link — opened that stand's own book`);

  // 5. A tap on a neighbour's book, standing on a stand: it selects that book, and E opens it.
  camera.camera.updateMatrixWorld(true);
  const caseOf = (id: string): string | undefined => LIBRARY_READABLE_SLOTS[BOOKS.findIndex((book) => book.id === id)]?.bookcase;
  let tapsOk = 0;
  let taps = 0;
  for (let i = 0; i < shelf.length; i += 1) {
    for (const j of [i - 1, i + 1]) {
      const target = shelf[j];
      const here = shelf[i]!;
      // A neighbour stands in the same case: the next case's first book is out of her reach.
      if (!target || caseOf(target.id) !== caseOf(here.id)) continue;
      child.stand(here.x, here.z, here.facing);
      // A fresh pick where she stands (a book opened and closed clears the selection, as the reader
      // does), so this measures the tap alone and never the hysteresis — that is 1-4's question.
      readerOpen = true;
      frame();
      readerOpen = false;
      run(0.6);
      const heldBefore = selection.selected?.id ?? 'nothing';
      const mesh = library.roomRoot.getObjectByName(`library.book.${target.id}`);
      camera.camera.updateMatrixWorld(true);
      const aim = mesh ? new Box3().setFromObject(mesh).getCenter(new Vector3()).project(camera.camera) : null;
      const tapped = aim ? selection.handleTap(aim.x, aim.y) : false;
      frame();
      const { selected, opened: got } = pressHere();
      const ok = tapped && heldBefore === here.zoneId && selected === target.zoneId && got === target.id;
      taps += 1;
      if (ok) tapsOk += 1;
      say(
        ok,
        `on '${here.id}''s stand (holding '${heldBefore}'), a tap on '${target.id}''s book at NDC (${aim ? `${aim.x.toFixed(3)}, ${aim.y.toFixed(3)}` : 'no mesh'}) ` +
          `${tapped ? 'landed on a zone' : 'MISSED every zone'}: selected '${selected}', and E opened ${got === null ? 'NOTHING' : `'${got}'`}${got === target.id ? '' : ` — WRONG, wanted '${target.id}'`}`,
      );
    }
  }
  say(taps === 8 && tapsOk === taps, `${tapsOk} of ${taps} taps on a neighbour's book selected that book, and E opened it`);

  // 6. Midway between two stands, swaying a hand's breadth either side: the selection holds still.
  const north = shelf[1]!;
  const south = shelf[2]!;
  const mid = { x: (north.x + south.x) / 2, z: (north.z + south.z) / 2 };
  /** A hand's breadth either side of the midpoint: well inside the band the rule keeps for a shelf like this (a quarter of the gap). */
  const SWAY = 0.08;
  /** How far past SWAY a stop may coast before the instrument, not the rule, is to blame. */
  const SWAY_SLACK = 0.04;
  walkTo(mid.x, mid.z);
  const settled = selection.selected?.id ?? 'nothing';
  let changes = 0;
  let last = settled;
  let nearest = Infinity;
  let furthest = 0;
  const along = (): number => {
    const here = child.room();
    // signed distance from the midpoint along the shelf line, + towards the north stand
    const dx = north.x - south.x;
    const dz = north.z - south.z;
    const length = Math.hypot(dx, dz);
    return ((here.x - mid.x) * dx + (here.z - mid.z) * dz) / length;
  };
  const watch = (): void => {
    const now = selection.selected?.id ?? 'nothing';
    if (now !== last) changes += 1;
    last = now;
    const a = along();
    nearest = Math.min(nearest, a);
    furthest = Math.max(furthest, a);
  };
  const swayTo = (sign: number): void => {
    const length = Math.hypot(north.x - south.x, north.z - south.z);
    const x = mid.x + (sign * SWAY * (north.x - south.x)) / length;
    const z = mid.z + (sign * SWAY * (north.z - south.z)) / length;
    for (let i = 0; i < Math.round(3 / CHILD_DT); i += 1) {
      const here = child.room();
      const left = Math.hypot(x - here.x, z - here.z);
      if (left <= COAST) break;
      frame(child.towards(x - here.x, z - here.z, false, touch));
      watch();
    }
    for (let i = 0; i < Math.round(0.6 / CHILD_DT); i += 1) {
      frame();
      watch();
    }
  };
  for (let cycle = 0; cycle < 4; cycle += 1) {
    swayTo(1);
    swayTo(-1);
  }
  const swayBand = band(north.zoneId, south.zoneId);
  const inside = Math.max(-nearest, furthest) <= SWAY + SWAY_SLACK;
  say(
    inside && changes === 0 && settled !== 'nothing',
    `midway between '${north.id}' and '${south.id}' (${mid.x.toFixed(2)}, ${mid.z.toFixed(2)}), swaying ${SWAY} m either way 4 times ` +
      `(she reached ${nearest.toFixed(3)} .. +${furthest.toFixed(3)} m along the shelf): the selection changed ${changes} time(s) from '${settled}' (0 wanted — no flicker; ` +
      `the band between the two: ${bandText(swayBand)})${inside ? '' : ' — the sway left its hand\'s breadth: the instrument, not the rule, failed'}`,
  );

  input.detach(keyTarget as unknown as Window);
  library.attachBookReader(null);
  for (const undo of restore) undo();
}
console.log('\nSTORY — the owl calls, flies to the big chair, the children sit, she reads a whole book, and everyone wanders off:');
{
  const player = child.player;
  const owl = library.owl;
  const kids = library.children;
  const seatId = LIBRARY_PLAYER_SEATS[0];
  const cushion = libraryCushion(seatId);
  const cushionTop = libraryCushionSize().top;
  const perch = owlPerch();
  const desk = { x: LIBRARY_LIBRARIAN_SPOT.x, y: 0, z: LIBRARY_LIBRARIAN_SPOT.z };

  // Her pets: three, bought and out, walking in her parade as `Game` wires it.
  gameStore.earn(1000);
  const pets: string[] = [];
  for (const id of ['pet.bunny', 'pet.kitten', 'pet.mouse']) {
    const spec = shopItem(id);
    const bought = spec ? gameStore.buy(spec) : null;
    if (bought?.outcome === 'kept') pets.push(id);
  }
  gameStore.setCarried(null);
  const parade = quietly(() => new Parade(player as never, world, camera));
  // Her own lattice, following the space she stands in, as `World.spaceBounds` lays it.
  const herLattice = (): ReturnType<typeof playerNavGrid> =>
    playerNavGrid({ physics: world.physics, spaceBounds: () => playBoundsAt(player.position.x, player.position.z), routeConnectors: world.routeConnectors });
  scene.add(parade.group);
  world.attachParade(parade);
  // One lattice of hers, as the game has one (`Game` hands the parade the
  // same instance her tap-to-walk lays): her companions route on it, and NAV
  // REBUILDS counts it — a second, never-laid copy would be built whole the
  // first time a companion stepped off the line, which no game frame does.
  const hers = herLattice();
  parade.setNavGrid(hers);
  child.also(parade as never);

  // Out from her cushion, away from the storyteller; her line forms up; then onto it on the stick, and sit.
  const facingChair = (libraryFacingStoryChair(cushion.at) * Math.PI) / 180;
  const away = facingChair + Math.PI;
  const start = { x: cushion.at.x + Math.sin(away) * 2.5, z: cushion.at.z + Math.cos(away) * 2.5 };
  child.stand(start.x, start.z, libraryFacingStoryChair(cushion.at));
  child.run(3);
  const lineBefore = parade.lineNow();
  const lightTouch = Math.min(1, Math.sqrt(2 * PLAYER_DECELERATION * 0.1) / PLAYER_MAX_SPEED);
  for (let frame = 0; frame < Math.round(8 / CHILD_DT); frame += 1) {
    const here = child.room();
    const left = Math.hypot(cushion.at.x - here.x, cushion.at.z - here.z);
    if (left <= 0.1) break;
    child.step(child.towards(cushion.at.x - here.x, cushion.at.z - here.z, false, left > 1.6 ? 1 : lightTouch));
  }
  child.run(1);
  library
    .interactZones()
    .find((zone) => zone.id === `library-sit:${seatId}`)
    ?.actions?.()
    .find((action) => action.id === PRIMARY_ACTION)
    ?.run();
  child.step();
  const sat = player.riding && library.playerIsSeated;
  const cardBefore = gameStore.get().collection[STORY_LISTENER_SECRET_ID]?.discovered === true;
  say(
    pets.length === 3 && lineBefore.out === pets.length && sat && !cardBefore,
    `set-up: ${pets.length} pets bought and ${lineBefore.out} out at her heels, then she sat on ${seatId} (riding ${player.riding}, seated ${library.playerIsSeated}); ` +
      `no Story listener card yet (the control: ${cardBefore ? 'ALREADY HELD' : 'not held'})`,
  );

  // `block-cushion`: a 0.9 m disc on cushion 4 — Juno's — before anyone is summoned.
  const blocked = mutating('block-cushion') ? blockDisc(OX + libraryCushion('cushion-4').at.x, OZ + libraryCushion('cushion-4').at.z, 0.9, 'block-cushion') : null;
  if (blocked !== null) note("DROPPED a 0.9 m disc on cushion 4 (Juno's) on purpose — this run must go red: not every child sits");
  if (mutating('no-story')) note('ASKED FOR NO STORY on purpose — this run must go red: the vacuity guard');
  else library.requestStoryTime();
  // NAV REBUILDS (docs/perf/FRAME-DROPS-2026-11.md, step 1): every lattice
  // in the game is counted from here to the end of the story, and every patch
  // is proved against a whole rebuild laid beside it.
  if (mutating('no-step-aside')) {
    STEP_ASIDE.enabled = false;
    note('COMPANIONS NEVER STEP ASIDE on purpose (before the crowd rule) — "every child sat" must go red: her pets stand in the central aisle');
  }
  if (mutating('nav-whole-rebuilds')) {
    NAV_GRID_BUILDS.patching = false;
    note('PATCHING TURNED OFF on purpose (every collider change rebuilds whole, as before step 1) — NAV REBUILDS must go red');
  }
  if (mutating('nav-short-patch')) {
    NAV_GRID_BUILDS.reachScale = 0;
    note("PATCHES CUT SHORT on purpose (no walker's margin round a change) — NAV REBUILDS' whole-vs-patched proof must go red");
  }
  // The lattices that plan while story time runs, exactly as the game builds
  // them: the park children's (`JourneyPlanner`'s garden grid — the one that
  // froze the frame, docs/perf/FRAME-DROPS-2026-11.md) and her own, which
  // follows the play bounds into the reading room. Each is asked a question
  // every frame of the story, as a route plan would ask it, so every collider
  // the story moves is met by every lattice that would see it.
  const sampleGround = (x: number, z: number, y: number): number => groundNear(world.physics, x, z, y);
  const navProbes = [
    new NavGrid(world.physics, PLAYER_PUT_DOWN, GARDEN_PLAY_BOUNDARY, world.routeConnectors),
    hers,
  ];
  const navAsk = (): void => {
    for (const grid of navProbes) grid.canStandAt(OX, OZ, LIBRARY_FLOOR_Y);
  };
  navAsk();
  NAV_GRID_BUILDS.verify = true;
  const navBefore = { full: NAV_GRID_BUILDS.full, patched: NAV_GRID_BUILDS.patched, cells: NAV_GRID_BUILDS.patchedCells, verified: NAV_GRID_BUILDS.verified, fullMs: NAV_GRID_BUILDS.fullMs, patchMs: NAV_GRID_BUILDS.patchMs };
  NAV_GRID_BUILDS.worstFullMs = 0;
  NAV_GRID_BUILDS.worstPatchMs = 0;
  NAV_GRID_BUILDS.mismatches.length = 0;

  const said = new Set<string>();
  const phaseAt: Partial<Record<StoryPhase, number>> = {};
  const seatedAt = kids.map(() => Number.NaN);
  const offSeat = kids.map(() => 0);
  const worstPose = { floor: 0, soles: 0, seat: 0 };
  let maxStep = 0;
  let longest = '';
  const last = kids.map((kid) => ({ x: kid.body.position.x, z: kid.body.position.z }));
  const anchor: (Vector3 | null)[] = kids.map(() => null);
  const readingDrift = kids.map(() => 0);
  let awayFrames = 0;
  let deskClearAway = true;
  let deskOverFrames = 0;
  let deskOverClear = 0;
  let deskOffFrames = 0;
  let perchedOff = Infinity;
  let perchedTouch: { points: number; touchable: number; first: string } | null = null;
  let petFrames = 0;
  let petsOutLeast = Infinity;
  let petsSeatedMost = 0;
  /** The owl's bubble against the room, a second into the reading, from her cushion's camera. */
  let bubbleCut: ReturnType<typeof owlBubbleBehindTheRoom> | null = null;
  /** Her bubble's tail against over her head, on every frame she spoke: frames by where she was, and the worst. */
  const trail = { wing: 0, chair: 0, desk: 0, worst: 0, worstAt: '' };
  /** Frames she read the story aloud from the chair, and how many of them the label manager drew her bubble on. */
  let readAloud = 0;
  let readDrawn = 0;
  /** Story time as the owl landed home — idle again: its clock, and how many stories it has told. */
  const toldBefore = library.storyTime.told;
  let landed: { nextIn: number; told: number } | null = null;
  const offCushionAt = kids.map(() => Number.NaN);
  let homeAt = Number.NaN;
  /** The top over her perch, read off the physics world the first frame she sits there: her head, her solid having flown with her. */
  let perchTopSat = Number.NaN;
  let prevFeet = new Vector3().copy(owl.feet);
  let flight: { from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number }; k: number } | null = null;
  /** Each flight's frames, as she landed it. */
  const flightFrames: number[] = [];
  const expected = { x: 0, y: 0, z: 0 };
  let t = 0;
  const LIMIT = 150;
  while (t < LIMIT) {
    child.step();
    navAsk();
    // The label manager decides, once a frame after every system, which labels are drawn (`Game.tick`'s order).
    world.labels.resolve(view, CHILD_DT);
    t += CHILD_DT;
    const phase = library.storyPhase;
    if (phaseAt[phase] === undefined) phaseAt[phase] = t;
    if (owl.lastSaid !== null) said.add(owl.lastSaid);
    // Her bubble follows her: on every frame she speaks, wherever she is.
    if (owl.speaking) {
      const off = owlBubbleOffHerHead();
      const where = owl.flying ? 'wing' : owl.perched ? 'chair' : 'desk';
      trail[where] += 1;
      if (off > trail.worst) {
        trail.worst = off;
        trail.worstAt = `on the ${where} ${t.toFixed(1)} s in, the owl's feet at room (${owl.feet.x.toFixed(2)}, ${owl.feet.z.toFixed(2)})`;
      }
    }
    if (phase === 'reading' && owl.speaking) {
      readAloud += 1;
      if (owl.bubble.sprite.visible) readDrawn += 1;
    }
    // The live owl on her path, at the progress she has made along it (a wait pauses her on it).
    if (owl.flying) {
      if (!flight) {
        const home = phase === 'dispersing';
        flight = { from: { x: prevFeet.x, y: prevFeet.y, z: prevFeet.z }, to: home ? desk : perch, k: 0 };
        liveFlight.flights += 1;
      }
      flight.k += 1;
      owlFlightPose(flight.from, flight.to, owl.flightProgress, expected);
      // flat-ok: two room-local points (her root in the room's group, the pure path's pose) in the reading room's own flat space
      liveFlight.worst = Math.max(liveFlight.worst, Math.hypot(owl.feet.x - expected.x, owl.feet.y - expected.y, owl.feet.z - expected.z));
      liveFlight.frames += 1;
      liveFlight.waited = Math.max(liveFlight.waited, owl.waited);
    } else {
      if (flight) flightFrames.push(flight.k);
      flight = null;
    }
    prevFeet.copy(owl.feet);
    if (!owl.atDesk) {
      awayFrames += 1;
      // Her solid goes with her (#891: a moving capsule at her real feet), so for the first second of her take-off she is
      // still over her own desk, rising: the spot is NOT clear for a child while her capsule is on it, and IS the frame
      // she has left it. Asked both ways, with a margin either side for the frame she crosses the line.
      const onTheSpot = Math.hypot(owl.feet.x - desk.x, owl.feet.z - desk.z) < library.owl.solid.colliders[0]!.radius() + PLAYER_RADIUS - 0.1 && owl.feet.y < KID_HEIGHT - 0.1;
      const offTheSpot = Math.hypot(owl.feet.x - desk.x, owl.feet.z - desk.z) > library.owl.solid.colliders[0]!.radius() + PLAYER_RADIUS + 0.1 || owl.feet.y > KID_HEIGHT + FEET_LIFT + 0.1;
      const clearNow = clearOfOwlToo(OX + desk.x, OZ + desk.z);
      if (onTheSpot) {
        deskOverFrames += 1;
        if (clearNow) deskOverClear += 1;
      } else if (offTheSpot) {
        deskOffFrames += 1;
        deskClearAway &&= clearNow;
      }
    }
    if (owl.perched) {
      if (Number.isNaN(perchTopSat)) perchTopSat = topOver(perch.x, perch.z, { people: true });
      // flat-ok: two room-local points (her root in the room's group, owlPerch()) in the reading room's own flat space
      perchedOff = Math.min(perchedOff, Math.hypot(owl.feet.x - perch.x, owl.feet.y - perch.y, owl.feet.z - perch.z));
      if (!perchedTouch) {
        // The owl as drawn on the chair: every visible point more than the resolver's slack outside every
        // solid that a child standing on clear floor could touch — none wanted.
        let points = 0;
        let touchable = 0;
        let first = '';
        visiblePoints(
          owl.handle.root,
          (p) => {
            points += 1;
            if (!clearOfOwlToo(OX + p.x, OZ + p.z, RESOLVER_SLACK)) return;
            const out = Math.atan2(p.x - perch.x, p.z - perch.z);
            for (let k = 0; k < 8; k += 1) {
              const bearing = out + ((k - 3.5) / 8) * Math.PI;
              const cx = p.x + Math.sin(bearing) * (PLAYER_RADIUS + 0.01);
              const cz = p.z + Math.cos(bearing) * (PLAYER_RADIUS + 0.01);
              if (onPlate(cx, cz) && clearOfOwlToo(OX + cx, OZ + cz)) {
                touchable += 1;
                if (!first) first = `(${p.x.toFixed(2)}, ${p.y.toFixed(2)} up, ${p.z.toFixed(2)}) from a child at (${cx.toFixed(2)}, ${cz.toFixed(2)})`;
                break;
              }
            }
          },
          library.roomRoot,
        );
        perchedTouch = { points, touchable, first };
      }
    }
    if (!bubbleCut && phase === 'reading' && owl.perched && owl.speaking && t - (phaseAt.reading ?? t) >= 1) bubbleCut = owlBubbleBehindTheRoom();
    if (library.playerIsSeated) {
      petFrames += 1;
      const line = parade.lineNow();
      petsOutLeast = Math.min(petsOutLeast, line.out);
      petsSeatedMost = Math.max(petsSeatedMost, line.seated);
    }
    kids.forEach((kid, i) => {
      const went = Math.hypot(kid.body.position.x - last[i]!.x, kid.body.position.z - last[i]!.z);
      if (went > maxStep) {
        maxStep = went;
        longest = `${kid.plan.name}, ${t.toFixed(2)} s, ${library.storyPhase}, from (${(last[i]!.x - OX).toFixed(2)}, ${(last[i]!.z - OZ).toFixed(2)}) to (${(kid.body.position.x - OX).toFixed(2)}, ${(kid.body.position.z - OZ).toFixed(2)})`;
      }
      last[i] = { x: kid.body.position.x, z: kid.body.position.z };
      const sitting = kid.driver.seated && kid.body.seated && !kid.body.hopping;
      if (sitting) {
        if (Number.isNaN(seatedAt[i]!)) seatedAt[i] = t - (phaseAt.gathering ?? t);
        offSeat[i] = Math.max(offSeat[i]!, Math.hypot(kid.body.position.x - kid.driver.seat.x, kid.body.position.z - kid.driver.seat.z));
        const errors = seatedErrors(kid.model, LIBRARY_FLOOR_Y, LIBRARY_FLOOR_Y + cushionTop);
        if (!(errors.floor <= worstPose.floor)) worstPose.floor = errors.floor;
        if (!(errors.soles <= worstPose.soles)) worstPose.soles = errors.soles;
        if (!(errors.seat <= worstPose.seat)) worstPose.seat = errors.seat;
        if (phase === 'reading') {
          anchor[i] ??= kid.body.position.clone();
          readingDrift[i] = Math.max(readingDrift[i]!, kid.body.position.distanceTo(anchor[i]!));
        }
      }
      if (phaseAt.dispersing !== undefined && Number.isNaN(offCushionAt[i]!) && !kid.body.seated) {
        const off = Math.hypot(kid.body.position.x - kid.driver.seat.x, kid.body.position.z - kid.driver.seat.z);
        if (off >= 1) offCushionAt[i] = t - phaseAt.dispersing;
      }
    });
    if (phaseAt.dispersing !== undefined && Number.isNaN(homeAt) && owl.atDesk && !owl.flying) homeAt = t - phaseAt.dispersing;
    if (phaseAt.dispersing !== undefined && phase === 'idle' && landed === null) landed = { nextIn: library.storyTime.nextIn, told: library.storyTime.told };
    if (phaseAt.dispersing !== undefined && phase === 'idle' && kids.every((kid, i) => !Number.isNaN(offCushionAt[i]!) || kid.driver.mode === 'stroll')) break;
  }
  if (blocked !== null) unblock(blocked);
  // #891: owl, children and pets are people (moving bodies), and the lattices see only the still world — so a story changes no
  // still collider and asks nothing of them: 0 patches through it is RIGHT, and it is no longer a story that exercises patching.
  // The patch machinery is still proved here, on a change of our own making: a still disc dropped in the middle of the room and taken
  // out again, each asked of both lattices (each patch proved against a whole rebuild laid beside it).
  const storyPatched = NAV_GRID_BUILDS.patched - navBefore.patched;
  {
    const disc = blockDisc(OX, OZ, 0.9, 'nav probe disc');
    navAsk();
    unblock(disc);
    navAsk();
  }
  {
    const full = NAV_GRID_BUILDS.full - navBefore.full;
    const patched = NAV_GRID_BUILDS.patched - navBefore.patched;
    const verified = NAV_GRID_BUILDS.verified - navBefore.verified;
    const cells = NAV_GRID_BUILDS.patchedCells - navBefore.cells;
    // The time it cost, against the 8.3 ms frame (CLAUDE.md, 120 fps) — reported, never asserted:
    // headless Node on a busy machine is no clock to gate on; the counts above are the gate.
    process.stderr.write(
      `NAV REBUILDS timing (this machine, Node, not asserted): whole builds ${(NAV_GRID_BUILDS.fullMs - navBefore.fullMs).toFixed(1)} ms in all, worst ${NAV_GRID_BUILDS.worstFullMs.toFixed(1)} ms; ` +
        `patches ${(NAV_GRID_BUILDS.patchMs - navBefore.patchMs).toFixed(1)} ms in all, worst ${NAV_GRID_BUILDS.worstPatchMs.toFixed(1)} ms (verification's own whole builds excluded)\n`,
    );
    NAV_GRID_BUILDS.verify = false;
    NAV_GRID_BUILDS.patching = true;
    NAV_GRID_BUILDS.reachScale = 1;
    say(
      full === 0 && patched > 0,
      `NAV REBUILDS: through the whole story (${t.toFixed(1)} s, the owl's flights and landings included: ${storyPatched} patch(es) of its own — people change no still collider) and a still disc dropped in and taken out again, ` +
        `${full} lattice(s) were rebuilt whole and ${patched} brought up to date by patching ${cells} cell(s) — must be 0 whole and at least 1 patch` +
        (patched === 0 ? ' (NO PATCH RAN: this clause asserts nothing about patching)' : ''),
    );
    say(
      verified === patched && NAV_GRID_BUILDS.mismatches.length === 0,
      `NAV REBUILDS: every patch matches a whole rebuild laid beside it, cell for cell and level for level — ${verified} of ${patched} proved` +
        (NAV_GRID_BUILDS.mismatches.length ? `; DIFFERENCES: ${NAV_GRID_BUILDS.mismatches.slice(0, 3).join(' | ')}` : ''),
    );
  }
  const book = BOOKS.find((candidate) => candidate.title !== '' && said.has(LIBRARY_LINES.owl.storyBegin(candidate.title))) ?? null;
  const reached = phaseAt.reading !== undefined;
  say(
    reached,
    reached
      ? `the story was read: called at ${(phaseAt.gathering ?? Number.NaN).toFixed(1)} s, the reading began ${((phaseAt.reading ?? 0) - (phaseAt.gathering ?? 0)).toFixed(1)} s after the call, ` +
          `the last word ${((phaseAt.dispersing ?? Number.NaN) - (phaseAt.reading ?? 0)).toFixed(1)} s later ('${book?.title ?? '?'}', ${book?.kind ?? '?'} book)`
      : `STORY ASSERTS NOTHING: story time never reached 'reading' in ${LIMIT} s (phases seen: ${Object.keys(phaseAt).join(', ')})`,
  );
  say(
    !!book && storyTimeMayRead(book),
    `the book is one story time may read (storyTimeMayRead — a picture book): '${book?.id ?? 'none'}' is a ${book?.kind ?? '?'} book`,
  );
  say(
    reached && kids.length === 3 && seatedAt.every((at) => at <= GATHER_TIMEOUT) && offSeat.every((off) => off <= 0.05),
    `every child sat on her own cushion within GATHER_TIMEOUT (${GATHER_TIMEOUT} s) of the call: ` +
      `${kids.map((kid, i) => `${kid.plan.name} ${Number.isNaN(seatedAt[i]!) ? 'NEVER' : `${seatedAt[i]!.toFixed(1)} s`} on ${kid.plan.seat}, at most ${offSeat[i]!.toFixed(3)} m off its middle`).join(', ')} (0.05 allowed)`,
  );
  say(
    worstPose.floor <= FLOOR_TOLERANCE && worstPose.soles <= FLOOR_TOLERANCE && worstPose.seat <= SEAT_TOLERANCE,
    `sat to listen: lowest drawn point at worst ${(worstPose.floor * 1000).toFixed(1)} mm off the floor, the worse sole ${(worstPose.soles * 1000).toFixed(1)} mm ` +
      `(${(FLOOR_TOLERANCE * 1000).toFixed(0)} allowed), hip pivot ${(worstPose.seat * 1000).toFixed(1)} mm off the cushion's top (${(SEAT_TOLERANCE * 1000).toFixed(0)} allowed)`,
  );
  say(
    maxStep <= NPC_RADIUS * 2,
    `no child's own step in any frame was over ${maxStep.toFixed(3)} m (${(NPC_RADIUS * 2).toFixed(2)} allowed, check:jitter's bound) — the hop onto her cushion and off it included`,
  );
  /** A hop, never a snap: a walk at the summons' pace is a few centimetres a frame, and a sit from a metre out must be too. */
  const HOP_STEP = 0.1;
  say(
    maxStep <= HOP_STEP,
    `sitting down and getting up are hops (${STORY_SIT_SECONDS} s), never snaps: the longest step any child took through the story was ${maxStep.toFixed(3)} m (${HOP_STEP} allowed; her walk ends a metre out): ${longest}`,
  );
  say(
    readingDrift.every((drift) => drift <= 0.05) && anchor.some((at) => at !== null),
    `while the story was read, no seated child moved more than ${Math.max(...readingDrift).toFixed(3)} m (0.05 allowed; ${anchor.filter((at) => at !== null).length} seated through it)`,
  );
  say(
    perchedOff <= 0.1,
    `the owl perched on the story chair within ${perchedOff.toFixed(3)} m of owlPerch() (${perch.x.toFixed(2)}, ${perch.y.toFixed(2)}, ${perch.z.toFixed(2)}; 0.1 allowed), ${OWL_PERCH_BACK} m back of its seat's middle`,
  );
  say(
    awayFrames > 0 && deskClearAway && deskOffFrames > 0 && deskOverFrames > 0 && deskOverClear === 0,
    `while she was away (${awayFrames} frames) her desk spot (${desk.x}, ${desk.z}) was clear for a child on all ${deskOffFrames} frames her capsule was off it: ${deskClearAway}; ` +
      `and NOT clear on the ${deskOverFrames - deskOverClear} of ${deskOverFrames} frames she was rising over it (${deskOverClear} clear) — her solid goes with her, the control that the question can say no`,
  );
  const chairSeat = libraryArmchairSize().seat;
  const perchTopGone = topOver(perch.x, perch.z, { people: true });
  say(
    Math.abs(perchTopSat - (perch.y + drawnOwlTop)) <= 0.002 && Math.abs(perchTopGone - chairSeat) <= 0.002,
    `solid on the chair: the top over her perch was ${perchTopSat.toFixed(3)} m the first frame she sat there — her head (${(perch.y + drawnOwlTop).toFixed(3)}: the seat ` +
      `${perch.y.toFixed(3)} and her drawn top ${drawnOwlTop.toFixed(3)}), a body nobody stands inside — and ${perchTopGone.toFixed(3)} m once she had flown home (the seat's, ${chairSeat.toFixed(3)})`,
  );
  say(
    !!perchedTouch && perchedTouch.points > 0 && perchedTouch.touchable === 0,
    `the owl as drawn on the chair: ${perchedTouch?.touchable ?? '?'} of her ${perchedTouch?.points ?? 0} visible points are beyond the chair's solids (by more than ${RESOLVER_SLACK} m) ` +
      `where a child standing on clear floor could touch them${perchedTouch?.first ? ` — e.g. ${perchedTouch.first}` : ''}`,
  );
  /** How far a bubble's tail may be from over her head: the anchor is written the frame she moves, so this is rounding. */
  const TAIL_OFF = 0.02;
  say(
    trail.desk > 0 && trail.chair > 0 && trail.worst <= TAIL_OFF,
    `her bubble follows her: on every frame she spoke through the story (${trail.desk} at her desk, the call; ${trail.chair} on the story chair, the reading) ` +
      `its tail was at most ${trail.worst.toFixed(3)} m from ${OWL_BUBBLE_OVER_HEAD} m over her head (${TAIL_OFF} allowed)${trail.worstAt ? `, the worst ${trail.worstAt}` : ''}` +
      `${trail.desk === 0 ? ' — SHE NEVER SPOKE AT HER DESK: the call was not measured' : ''}${trail.chair === 0 ? ' — SHE NEVER SPOKE ON THE CHAIR: nothing measured there' : ''}`,
  );
  say(
    trail.wing === 0 && liveFlight.frames > 0,
    `her flights are silent, so her bubble never hides her flying over the stacks (browser QA round 1): she spoke on ${trail.wing} of her ${liveFlight.frames} frames on the wing — the call is said at her desk, and she takes off when it is said`,
  );
  say(
    readAloud > 0 && readDrawn === readAloud,
    `the child on her cushion can read the story: the label manager drew the owl's bubble on ${readDrawn} of the ${readAloud} frames she read aloud (every one wanted; the screen ${SCREEN.width}×${SCREEN.height})`,
  );
  const bubbleHers = !!bubbleCut && bubbleCut.offHerHead <= TAIL_OFF && bubbleCut.drawn;
  say(
    !!bubbleCut && bubbleHers && (bubbleCut.behind === 0 || !bubbleCut.depthTested),
    `her bubble as she reads from the chair, seen from her cushion — hers, its tail ${bubbleCut?.offHerHead.toFixed(3) ?? '?'} m off over her head (${TAIL_OFF} allowed), drawn ${bubbleCut?.drawn ?? false}: ` +
      `${bubbleCut?.behind ?? '?'} of ${bubbleCut?.points ?? 0} points of it stand behind the room's own furniture from the camera` +
      `${bubbleCut?.first ? ` (e.g. ${bubbleCut.first})` : ''}; it is drawn ${bubbleCut?.depthTested === false ? 'over the scenery (depthTest off), so none of it is cut' : 'DEPTH-TESTED, so it is cut there'}`,
  );
  if (bubbleCut && bubbleHers && bubbleCut.behind === 0) note("STORY: the owl's bubble cleared the room's furniture from this camera — the bubble clause asserted nothing about its depth on this run");
  const pages = book?.pages.map((page) => page.text) ?? [];
  const missing = [
    ...(book ? [LIBRARY_LINES.owl.storyBegin(book.title)] : ['the title line']),
    ...pages,
    ...LIBRARY_LINES.owl.storyEnd,
  ].filter((line) => !said.has(line));
  say(
    !!book && missing.length === 0,
    `she read it all aloud: the title line, all ${pages.length} pages and both ending lines${missing.length ? ` — MISSING ${missing.map((line) => `"${line}"`).join(', ')}` : ''}`,
  );
  say(
    petFrames > 0 && petsOutLeast === pets.length && petsSeatedMost === 0,
    `her pets, a seat not a ride (Jim, 19 Oct): over ${petFrames} frames sitting, at least ${petsOutLeast === Infinity ? '?' : petsOutLeast} of her ${pets.length} out at her heels, ${petsSeatedMost} in a seat beside her`,
  );
  const card = gameStore.get().collection[STORY_LISTENER_SECRET_ID]?.discovered === true;
  say(card, `sitting through the whole story earned her the Story listener card: ${card}`);
  say(
    offCushionAt.every((at) => at <= 20) && homeAt <= 10,
    `afterwards every child was up and a metre off her cushion within ${Math.max(...offCushionAt).toFixed(1)} s of the last word ` +
      `(${kids.map((kid, i) => `${kid.plan.name} ${offCushionAt[i]!.toFixed(1)} s`).join(', ')}; 20 allowed), and the owl home, solid, within ${homeAt.toFixed(1)} s (10 allowed)`,
  );
  const flightLength = Math.round(OWL_FLIGHT_SECONDS / CHILD_DT);
  say(
    flightFrames.length === 2 && flightFrames.every((frames) => Math.abs(frames - flightLength) <= 2) && liveFlight.waited === 0,
    `nobody was in her way: her ${flightFrames.length} flights took ${flightFrames.join(' and ')} frames (${flightLength} for OWL_FLIGHT_SECONDS ${OWL_FLIGHT_SECONDS} s, 2 allowed either way), ` +
      `and she waited ${liveFlight.waited.toFixed(2)} s for anybody (the child on her cushion, her pets at her heels, the children on theirs)`,
  );
  say(
    landed !== null && landed.told === toldBefore + 1 && landed.nextIn === STORY_EVERY,
    `the owl home, story time is idle again with one more story told (${toldBefore} → ${landed?.told ?? '?'}) and the next story's clock set to ${landed?.nextIn ?? '?'} s (STORY_EVERY ${STORY_EVERY} s)` +
      `${landed === null ? ' — STORY TIME NEVER CAME BACK TO IDLE' : ''}`,
  );
  storyHeard = book;
  // She is one of the people (#891): her capsule is in their group, so the fill counts people in the way, the marching body put away first (as in OWL).
  putMarcherAway();
  const seen = fill(physics, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z, PLAYER_RADIUS, true);
  say(!reachedAt(seen, OX + desk.x, OZ + desk.z) && owl.atDesk, `back behind her desk, her middle is unreachable again (the fill from the arrival: ${seen.reached.size} cells)`);
  note(
    `STORY: '${book?.id ?? 'none'}'; phases ${Object.entries(phaseAt).map(([phase, at]) => `${phase} ${at.toFixed(1)} s`).join(', ')}; ` +
      `${liveFlight.flights} flight(s), ${liveFlight.frames} flying frames; ${petFrames} frames sitting with ${pets.length} pets; ${child.frames} frames stepped so far`,
  );
  // Up again, for whoever comes next.
  library.standUp();
  child.run(0.5);
  // And her three pets put away (Parade.dispose): pets are people, solid to every body marched or walked after this, and they follow her about
  // the room. They stood across the den's doorway (a kitten and a bunny at (-12.6, -3.9): all three marches aimed at the open doorway stopped on them),
  // on the spot the dragon's head is asked to turn to, and in front of her when the camera tests walk her off. None of those sections is about pets.
  parade.dispose();
  scene.remove(parade.group);
  note('the three pets of STORY were put away (Parade.dispose) at its end: pets are solid people, and every later section would be measuring them rather than what it names');
}

console.log("\nFLIGHT — the owl's path to the story chair and home: over every solid with room to spare, and the live owl on it:");
{
  const owl = library.owl;
  const perch = owlPerch();
  const desk = { x: LIBRARY_LIBRARIAN_SPOT.x, y: 0, z: LIBRARY_LIBRARIAN_SPOT.z };
  /** Her drawn plan reach in flight, at an opening of her wings' beat: a fresh model, the beat at either extreme. */
  const reachAt = (open: number): number => {
    let reach = 0;
    for (const sign of [1, -1]) {
      const fresh = createLibraryOwl();
      fresh.wingL.rotation.z = sign * OWL_WING_BEAT * open;
      fresh.wingR.rotation.z = -sign * OWL_WING_BEAT * open;
      reach = Math.max(reach, visibleReachXZ(fresh.root));
    }
    return reach;
  };
  const OPENINGS = [0, 0.25, 0.5, 0.75, 1].map((open) => ({ open, reach: reachAt(open) }));
  const reachFor = (open: number): number => OPENINGS.find((entry) => entry.open >= open - 1e-9)?.reach ?? OPENINGS[OPENINGS.length - 1]!.reach;
  const CLEAR_OVER = 0.3;
  /** A top this far over the floor is a solid on it; less is the floor itself. */
  const SOLID_OVER_FLOOR = 0.02;
  // Her landing and her take-off are her own: the story chair she sits down in (stepped past by
  // the ray), and her own solid (one of the people, which a ray steps past unless asked).
  const chairSolid = library.solids.find((solid) => solid.what === LIBRARY_STORY_CHAIR.id)?.solid;
  const chairCollider = chairSolid instanceof Solid ? chairSolid.collider : null;
  if (!chairCollider) throw new Error(`FLIGHT: the story chair ('${LIBRARY_STORY_CHAIR.id}') has no solid`);
  const flights = [
    { what: 'desk → story chair', from: desk, to: perch },
    { what: 'story chair → desk', from: perch, to: desk },
  ];
  let worst = { margin: Infinity, at: '', top: 0 };
  let over = 0;
  const pose = { x: 0, y: 0, z: 0 };
  for (const leg of flights) {
    for (let i = 0; i <= 400; i += 1) {
      const t = i / 400;
      owlFlightPose(leg.from, leg.to, t, pose);
      const reach = reachFor(owlWingOpening(t));
      let top = -Infinity;
      for (let k = 0; k <= 16; k += 1) {
        const r = k === 0 ? 0 : reach;
        const bearing = (k / 16) * Math.PI * 2;
        const over = topOver(pose.x + Math.sin(bearing) * r, pose.z + Math.cos(bearing) * r, { exclude: chairCollider });
        // Over a SOLID: the floor is a solid now, a hair over its own nominal
        // height (the drawn slab), and read as one it made every sample of both
        // flights "over a solid, 0.00 m under her feet" (802 of 802).
        if (over > SOLID_OVER_FLOOR) top = Math.max(top, LIBRARY_FLOOR_Y + over);
      }
      if (top === -Infinity) continue;
      over += 1;
      const margin = pose.y - (top - LIBRARY_FLOOR_Y); // flat-ok: the reading room's own flat floor, off the sphere
      if (margin < worst.margin) worst = { margin, at: `${leg.what} at t ${t.toFixed(3)}, (${pose.x.toFixed(2)}, ${pose.y.toFixed(2)}, ${pose.z.toFixed(2)})`, top: top - LIBRARY_FLOOR_Y };
    }
  }
  const stack = libraryBookcaseSize('stack').height;
  say(
    over > 0 && worst.margin >= CLEAR_OVER,
    `both flights sampled at 401 points with her drawn plan reach in flight (${OPENINGS.map((entry) => entry.reach.toFixed(2)).join('/')} m as her wings open): over a solid at ${over} of them, ` +
      `her feet at least ${worst.margin.toFixed(2)} m over its top (${CLEAR_OVER} wanted; the least ${worst.at}, over a top of ${worst.top.toFixed(2)} m); ` +
      `her cruise ${owlCruiseHeight().toFixed(2)} m against the stacks' ${stack.toFixed(2)} m`,
  );
  say(
    liveFlight.flights >= 2 && liveFlight.frames > 0 && liveFlight.worst <= 0.01,
    `the live owl flew owlFlightPose itself: ${liveFlight.flights} flights, ${liveFlight.frames} frames, at most ${(liveFlight.worst * 100).toFixed(2)} cm off it (1 cm allowed)`,
  );
  note(`FLIGHT: ${OWL_FLIGHT_SECONDS} s a flight, cruise ${owlCruiseHeight().toFixed(2)} m (the stacks' ${stack.toFixed(2)} + ${OWL_CRUISE_OVER_STACKS}); the owl's own desk solid and the chair she lands in left out of the sweep; ${owl.atDesk ? 'she is home' : 'SHE IS NOT HOME'}`);
}


/**
 * **NEVER INSIDE HER** (browser QA round 1, 23 Oct 2026) — the owl is solid
 * wherever she is drawn, and never moves into anybody.
 *
 * QA found the two drawn inside each other twice: the child hopped onto the
 * story chair's seat and stood inside the reading owl (her only solid was her
 * desk's; the seat is a top), and the owl flew home onto a child standing in
 * her spot behind the desk (her desk solid deliberately waited, so she stood
 * drawn through the child). Now she has a solid on the chair, one moving body
 * on the wing, and she waits for anybody in her way (`LibraryOwl`'s class doc).
 *
 * **The instrument** is the thing QA saw, measured: every visible point of the
 * owl as the game poses her, each frame, inside the real child's own collision
 * cylinder (`PLAYER_RADIUS` round her feet, `KID_HEIGHT` tall — what every
 * solid in the game keeps her out of) by more than the resolver's slack. It
 * has a control first: a cylinder stood on the owl's own feet finds her inside
 * it, one 2.5 m off finds nothing. Then, each by the real child on the stick
 * — her three pets at her heels, the library's children strolling — with the
 * real owl flying by her own `flyTo` (story time not asked, its clock held),
 * each from a state it sets up and asserts:
 *
 * 1. **the seat, the owl on it** (QA's major): hops at the seat from the floor
 *    at its front and from the tops of cushions 4 and 5, at three moments of a
 *    step — she is never up on the chair, the owl never inside her;
 * 2. **the seat, the child on it first**: the owl comes to the chair and waits
 *    over her, never moving her, and perches once she has stepped down;
 * 3. **her desk spot, the child in it** (QA's other major): the owl comes home,
 *    waits over her through three hops, and lands once she has walked out,
 *    her desk solid back;
 * 4. **beside her at take-off**: the child pressed against her north side,
 *    where the flight goes — she rises straight up, wings folded, without
 *    waiting, touching or moving her; and (4b) **the child waiting at the
 *    chair's front** as the owl comes to it — QA's own spot — she comes
 *    straight down over the chair and lands without waiting;
 * 5. **on her head at take-off**: she does not fly off with the child on her
 *    head, and goes once the child has stepped off.
 *
 * Who she waited for is reported with each (`LibraryOwl.waitingFor`).
 *
 * Proved red by hand (the handoff, with the geometry): her body taken out as
 * she perches; the wait taken out (`wouldTouch` always false); her solids' top
 * at the rest pose's height; no headroom; the old slanting way down.
 */
console.log('\nNEVER INSIDE HER — the owl is solid wherever she is drawn, and never flies into anybody or comes down on them:');
{
  const spot = LIBRARY_LIBRARIAN_SPOT;
  const perch = owlPerch();
  const chair = libraryArmchairSize();
  const seatTop = chair.seat;
  /** A room-local point in the story chair's own frame (+Z its front, the way its sitter looks). */
  const chairLocal = (x: number, z: number): { x: number; z: number } => {
    const yaw = (LIBRARY_STORY_CHAIR.facing * Math.PI) / 180;
    const dx = x - LIBRARY_STORY_CHAIR.at.x;
    const dz = z - LIBRARY_STORY_CHAIR.at.z;
    return { x: dx * Math.cos(yaw) - dz * Math.sin(yaw), z: dx * Math.sin(yaw) + dz * Math.cos(yaw) };
  };
  /** Up on the story chair: her feet on its seat's top, her middle over the chair or just off its front (QA stood her there). */
  const upOnTheChair = (): boolean => {
    const at = chairLocal(child.room().x, child.room().z);
    const front = chair.centreZ + chair.depth / 2;
    return (
      Math.abs(at.x - chair.centreX) <= chair.width / 2 + 0.1 &&
      at.z <= front + 0.35 &&
      Math.abs(child.player.position.y - (LIBRARY_FLOOR_Y + seatTop)) <= 0.03 // flat-ok: her feet over the reading room's own flat floor
    );
  };

  /**
   * **On the story chair at all**: on her feet, on any part of it — its seat, an arm or its back. Her
   * body (1.24 m across, rounded at its foot) is wider than the seat between the chair's arms, so on
   * her own body (#891) a child up on the chair stands on its arms and back, her feet 0.6-1.2 m up,
   * never at the seat's own height ({@link upOnTheChair}, which the seat with the owl on it still
   * counts): a hop from cushion 5, QA's way, comes down on its back.
   */
  const onTheChair = (): boolean => {
    if (child.player.isAirborne) return false;
    const ground = (child.player as unknown as { body: { ground: Parameters<typeof world.physics.infoOf>[0] | null } }).body.ground;
    return ground !== null && world.physics.infoOf(ground)?.what === LIBRARY_STORY_CHAIR.id;
  };
  /** Which part of the story chair she stands on, by her feet's height over the floor. */
  const onTheChairAt = (): string => {
    const feet = child.player.position.y - LIBRARY_FLOOR_Y; // flat-ok: her feet over the reading room's own flat floor
    return Math.abs(feet - seatTop) <= 0.03 ? 'seat' : `top ${feet.toFixed(2)} m up (an arm or its back)`;
  };

  /**
   * How much of the owl is drawn inside **her body** stood on `feet` (world): an upright capsule
   * `radius` round and `height` tall, as her own body is (`Player`'s `CharacterBody`, PLAYER_RADIUS
   * by KID_HEIGHT) — deeper than the resolver's slack.
   *
   * It was an upright cylinder of the same size, the old engine's body for her (#891). Her body is a
   * capsule now, rounded at its foot: the cylinder's rim at her feet is air beside her, and an owl
   * she rests a hop against (her rounded bottom on the owl's shoulder) was "inside her" there on 349
   * of 864 frames of hops at the chair, none of them inside her body (measured: 0 of 864). The
   * control below stands the instrument on the owl's own feet; `LIBRARY_CHECK_MUTATE=owl-not-solid`
   * takes the owl's body out of the world and the hops go into her.
   */
  const owlDrawnInside = (feet: Readonly<Vector3>, radius: number, height: number): { points: number; inside: number; first: string } => {
    let points = 0;
    let inside = 0;
    let first = '';
    const fx = feet.x - OX;
    const fy = feet.y - LIBRARY_FLOOR_Y; // flat-ok: the reading room's own flat floor
    const fz = feet.z - OZ;
    const low = Math.min(radius, height / 2);
    const high = Math.max(height - radius, height / 2);
    visiblePoints(
      owl.handle.root,
      (p) => {
        points += 1;
        const up = p.y - fy; // flat-ok: a height in the reading room's own flat space
        const along = Math.min(Math.max(up, low), high);
        if (Math.hypot(p.x - fx, up - along, p.z - fz) > radius - RESOLVER_SLACK) return;
        inside += 1;
        if (!first) first = `(${p.x.toFixed(2)}, ${p.y.toFixed(2)} up, ${p.z.toFixed(2)})`;
      },
      library.roomRoot,
    );
    return { points, inside, first };
  };
  /** Every frame of a scenario: on how many the owl was drawn inside the child, the worst and where, frames she was up on the chair, and who the owl waited for. */
  interface Watch {
    frames: number;
    insideFrames: number;
    worst: number;
    worstAt: string;
    onChair: number;
    readonly waitedFor: Set<string>;
  }
  const watching = (): Watch => ({ frames: 0, insideFrames: 0, worst: 0, worstAt: '', onChair: 0, waitedFor: new Set() });
  const look = (into: Watch, what: string): void => {
    into.frames += 1;
    if (owl.waitingFor) into.waitedFor.add(owl.waitingFor);
    if (upOnTheChair() && owl.perched) into.onChair += 1;
    const seen = owlDrawnInside(child.player.position, PLAYER_RADIUS, KID_HEIGHT);
    if (seen.inside === 0) return;
    into.insideFrames += 1;
    if (seen.inside <= into.worst) return;
    into.worst = seen.inside;
    const at = child.player.position;
    into.worstAt =
      `${what}: ${seen.inside} of her ${seen.points} points inside the child, e.g. ${seen.first}; the child's feet at room ` +
      `(${(at.x - OX).toFixed(2)}, ${(at.y - LIBRARY_FLOOR_Y).toFixed(2)} up, ${(at.z - OZ).toFixed(2)})`; // flat-ok: room-local, the reading room's own flat space
  };
  /** Steps `seconds` (or until `until`), watching every frame; hands back the seconds `until` took, or NaN. */
  const run = (into: Watch, what: string, seconds: number, steer?: Steer, until?: () => boolean): number => {
    for (let i = 0; i < Math.round(seconds / CHILD_DT); i += 1) {
      child.step(steer);
      look(into, what);
      if (until?.()) return (i + 1) * CHILD_DT;
    }
    return Number.NaN;
  };
  const verdict = (watch: Watch): string =>
    (watch.insideFrames === 0
      ? `the owl drawn inside her on 0 of ${watch.frames} frames`
      : `the owl drawn INSIDE HER on ${watch.insideFrames} of ${watch.frames} frames — the worst ${watch.worstAt}`) +
    `; she waited for ${watch.waitedFor.size ? [...watch.waitedFor].join(', ') : 'nobody'}`;
  /** The top over a room-local point: a solid's, or the floor's. */
  const topAt = (x: number, z: number): number => topOver(x, z, { people: true });
  /**
   * **The owl home, or on the chair, with the child well out of her way first** (at the desk's front,
   * her pets with her) — a scenario's starting state, asserted: a set-up that did not happen throws, and
   * says who the owl was waiting for.
   */
  const settle = (home: boolean, into: Watch, what: string): void => {
    child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
    child.run(1);
    if (home ? owl.atDesk : owl.perched) return;
    owl.flyTo(home);
    const took = run(into, what, OWL_FLIGHT_SECONDS + 6, undefined, () => (home ? owl.atDesk : owl.perched));
    // A set-up that did not happen fails this clause and lets the run go on (it
    // used to throw, and one stuck owl took the rest of the check with it:
    // every clause after it read as never run).
    if (Number.isNaN(took)) say(false, `NEVER INSIDE HER: ${what} — the owl never got there in ${OWL_FLIGHT_SECONDS + 6} s (waiting for: ${owl.waitingFor || 'nobody'}; flying ${owl.flying}, progress ${owl.flightProgress.toFixed(3)}) — the scenarios after it start from wherever she is`);
  };

  // CONTROL — the instrument finds the owl inside a child's body stood on her own feet, and nothing in one 2.5 m off.
  const atHer = new Vector3(OX + owl.feet.x, LIBRARY_FLOOR_Y + owl.feet.y, OZ + owl.feet.z);
  const onHer = owlDrawnInside(atHer, PLAYER_RADIUS, KID_HEIGHT);
  const offHer = owlDrawnInside(atHer.clone().add(new Vector3(0, 0, -2.5)), PLAYER_RADIUS, KID_HEIGHT);
  say(
    owl.atDesk && onHer.inside > 0 && offHer.inside === 0,
    `CONTROL — the instrument: a child's body (a capsule r ${PLAYER_RADIUS}, ${KID_HEIGHT} m) stood on the owl's own feet has ${onHer.inside} of her ${onHer.points} drawn points inside it; ` +
      `one 2.5 m north of her, ${offHer.inside}`,
  );
  // Proof: the owl's body out of the world, so nothing but the instrument stands between them.
  if (mutating('owl-not-solid')) world.physics.setMoverEnabled(owl.solid, false);

  // Her solids' shapes against her drawn body measured apart on fresh models: perched, a box of her
  // outline — inside the chair's own plan, so a child at the chair's front or sides is never in her way;
  // in the air, a disc of her reach at her wings' widest beat.
  const drawnPerch = perchShape(createLibraryOwl());
  const drawnFlightReach = flightReach(createLibraryOwl());
  const box = owl.perchBox;
  const perchYaw = (perch.facing * Math.PI) / 180;
  const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => {
    const lx = box.offX + sx * box.halfX;
    const lz = box.offZ + sz * box.halfZ;
    return chairLocal(perch.x + lx * Math.cos(perchYaw) + lz * Math.sin(perchYaw), perch.z - lx * Math.sin(perchYaw) + lz * Math.cos(perchYaw));
  }));
  const chairFront = chair.centreZ + chair.depth / 2;
  const chairHalfWidth = chair.width / 2;
  const frontInside = chairFront - Math.max(...corners.map((corner) => corner.z));
  const sidesInside = chairHalfWidth - Math.max(...corners.map((corner) => Math.abs(corner.x - chair.centreX)));
  say(
    Math.abs(box.halfX - drawnPerch.halfX) <= 0.002 &&
      Math.abs(box.halfZ - drawnPerch.halfZ) <= 0.002 &&
      Math.abs(box.offZ - drawnPerch.offZ) <= 0.002 &&
      box.rounding === 0 &&
      frontInside >= 0 &&
      sidesInside >= 0 &&
      owl.flightRadius >= drawnFlightReach - 0.002,
    `her solid on the story chair: a box of ${(box.halfX * 2).toFixed(3)} × ${(box.halfZ * 2).toFixed(3)} m about her middle (+${box.offZ.toFixed(3)} ahead), against her drawn outline there ` +
      `${(drawnPerch.halfX * 2).toFixed(3)} × ${(drawnPerch.halfZ * 2).toFixed(3)} (a fresh model: breath at its widest, head straight, wings down; 2 mm allowed) — ` +
      `${frontInside.toFixed(3)} m inside the chair's front and ${sidesInside.toFixed(3)} m inside its sides (OWL_PERCH_BACK ${OWL_PERCH_BACK}); its top her head on the seat ` +
      `${(perch.y + drawnOwlTop).toFixed(3)}; in the air a moving disc r ${owl.flightRadius.toFixed(3)} against her drawn reach at the widest beat ${drawnFlightReach.toFixed(3)} m`,
  );

  // 1. The seat, the owl on it: hops at the seat from the floor at its front (QA's spot between
  // cushions 4 and 5) and from the tops of cushions 4 and 5 (QA's other road, "Up+Left from cushion
  // 5"), each at three moments of a step.
  const toChair = watching();
  settle(false, toChair, 'flying to the chair');
  const seatTopPerched = topAt(perch.x, perch.z);
  const cushionTop = libraryCushionSize().top;
  const seatFront = { x: perch.x - 0.2, z: perch.z + 0.5 };
  const STARTS = [
    { what: "the floor at the chair's front", x: 4.0, z: -9.95, up: 0, dx: seatFront.x - 4.0, dz: seatFront.z + 9.95 },
    { what: 'the top of cushion 5', x: libraryCushion('cushion-5').at.x, z: libraryCushion('cushion-5').at.z, up: cushionTop, dx: -0.55, dz: -0.85 },
    { what: 'the top of cushion 4', x: libraryCushion('cushion-4').at.x, z: libraryCushion('cushion-4').at.z, up: cushionTop, dx: 0.55, dz: -0.85 },
  ];
  /** Stood at a start: on the floor, or on a cushion's top (a teleport to its height, as a child who climbed it is). */
  const standAt = (start: (typeof STARTS)[number]): void => {
    child.player.teleportTo(OX + start.x, LIBRARY_FLOOR_Y + start.up, OZ + start.z, Math.PI);
    camera.snapTo(child.player.position);
    child.run(0.3);
  };
  /** QA's hop: the stick held toward the seat, jump pressed `after` seconds in, the stick let go `hold` seconds in. */
  const hopAtTheSeat = (start: (typeof STARTS)[number], after: number, hold: number, into: Watch | null): void => {
    const steer = child.towards(start.dx, start.dz);
    for (let i = 0; i < Math.round(1.6 / CHILD_DT); i += 1) {
      if (i === Math.round(after / CHILD_DT)) child.input.pressVirtual('jump');
      child.step(i * CHILD_DT < hold ? steer : undefined);
      if (into) look(into, `hopping at the seat from ${start.what}, the jump ${after} s in`);
    }
  };
  const hops = watching();
  let hopsTried = 0;
  for (const start of STARTS) {
    for (const after of [0.06, 0.15, 0.3]) {
      standAt(start);
      hopAtTheSeat(start, after, 0.45, hops);
      hopsTried += 1;
    }
  }
  say(
    owl.perched && Math.abs(seatTopPerched - (perch.y + drawnOwlTop)) <= 0.002 && hops.onChair === 0 && hops.insideFrames === 0 && toChair.insideFrames === 0,
    `the seat with the owl on it (QA's major): perched (${owl.perched}), the top over her perch ${seatTopPerched.toFixed(3)} m — her head; ` +
      `${hopsTried} hops at the seat from its front and from cushions 4 and 5 — the child up on the chair on ${hops.onChair} frames, ${verdict(hops)}; flying in, ${verdict(toChair)}`,
  );

  // 2. The seat, the child on it first: the owl home, the child hops up the way QA did, the owl comes — and waits.
  const home1 = watching();
  settle(true, home1, 'flying home');
  let upOn = false;
  let upHow = 'none of four hops from cushion 5';
  for (const hold of [0.38, 0.3, 0.45, 0.52]) {
    standAt(STARTS[1]!);
    hopAtTheSeat(STARTS[1]!, 0.06, hold, null);
    upOn = onTheChair();
    if (upOn) {
      upHow = `a hop from cushion 5, the stick let go ${hold} s in, onto its ${onTheChairAt()}`;
      break;
    }
  }
  child.run(0.3);
  const onSeatAt = child.room();
  const putDownsOnSeat = child.player.putDowns;
  const firstOn = watching();
  owl.flyTo(false);
  run(firstOn, 'the owl coming to the chair with the child on its seat', 6);
  const waitedOverHer = owl.waited;
  const waitingThen = owl.waitingFor;
  const stillUp = onTheChair();
  const perchedOnHer = owl.perched;
  const offAt = child.room();
  const stayedPut = Math.hypot(offAt.x - onSeatAt.x, offAt.z - onSeatAt.z);
  const putDownsWaited = child.player.putDowns - putDownsOnSeat;
  // Down off the chair the way she came, and off with her pets along the north aisle, out of the owl's way.
  // Down off the chair the way she came, over cushion 5's top (a step, climbed walking into it: the floor
  // in front of the chair between cushions 4 and 5 is narrower than she is), and then she goes — stood at the
  // desk's front, as a child who walked off would be; her pets walk after her.
  const back = child.room();
  run(firstOn, 'the child stepping down off the seat over cushion 5, the owl waiting over her', 0.8, child.towards(libraryCushion('cushion-5').at.x + 0.6 - back.x, libraryCushion('cushion-5').at.z + 0.6 - back.z));
  const steppedTo = child.room();
  child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
  const goneTo = child.room();
  const perchedAfter = run(firstOn, 'the owl perching once the seat is free', OWL_FLIGHT_SECONDS + 8, undefined, () => owl.perched);
  say(
    upOn && stillUp && !perchedOnHer && waitedOverHer > 2 && waitingThen === 'the child' && stayedPut <= 0.01 && !Number.isNaN(perchedAfter) && firstOn.insideFrames === 0,
    `the child on the chair first (up on it: ${upOn}, by ${upHow}, at room (${onSeatAt.x.toFixed(2)}, ${onSeatAt.z.toFixed(2)})): the owl came and waited ${waitedOverHer.toFixed(1)} s for '${waitingThen || 'nobody'}' ` +
      `(perched on her: ${perchedOnHer}; the child moved ${stayedPut.toFixed(3)} m meanwhile, 0.01 allowed; still up on the chair: ${stillUp}), and perched ${perchedAfter.toFixed(1)} s after she had gone ` +
      `(stepped down to room (${steppedTo.x.toFixed(2)}, ${steppedTo.z.toFixed(2)}), then off to the desk's front (${goneTo.x.toFixed(2)}, ${goneTo.z.toFixed(2)})); ${verdict(firstOn)}`,
  );
  say(
    upOn && putDownsWaited === 0,
    `nothing about where she stood changed with the owl waiting over her (${OWL_HEADROOM} m of headroom kept over a head, a step): ${putDownsWaited} put-down(s) ` +
      `while the owl waited (none wanted; an owl hovering a hand over her hair once made the chair's arm — a step she could climb — a wall, and put her down on a cushion 1.25 m off)`,
  );

  // 3. Her desk spot, the child in it (QA's other major): the owl comes home, waits over her through three hops, lands once she has walked out.
  const toChair2 = watching();
  settle(false, toChair2, 'flying to the chair');
  child.stand(spot.x, spot.z, 0);
  child.run(0.5);
  const inSpot = child.room();
  // The spot clear of the owl and the crowd — the child standing in it is not what is asked about (#891: she is a body in the world now, her head 1.651 m over the floor).
  const spotClear = topOver(spot.x, spot.z, { people: true, exclude: (child.player as unknown as { body: CharacterBody }).body.collider }) <= 0.01;
  const homing = watching();
  owl.flyTo(true);
  run(homing, 'the owl coming home with the child in her spot', 6);
  const waitedHome = owl.waited;
  const waitingHome = owl.waitingFor;
  const landedOnHer = owl.atDesk;
  const stood = child.room();
  const moved = Math.hypot(stood.x - inSpot.x, stood.z - inSpot.z);
  for (let hop = 0; hop < 3; hop += 1) {
    child.input.pressVirtual('jump');
    run(homing, `hop ${hop + 1} under the waiting owl`, 1.2);
  }
  // Out from behind the desk the way a child goes: north onto the entrance hall's aisle, and off east along it, her pets after her.
  run(homing, 'the child walking out of her spot, north', 0.3, child.towards(0, -1));
  run(homing, 'the child going off east along the aisle, her pets after her', 1.2, child.towards(1, 0));
  const leftTo = child.room();
  const landed = run(homing, 'the owl landing once her spot is free', OWL_FLIGHT_SECONDS + 8, undefined, () => owl.atDesk);
  const deskTop = topAt(spot.x, spot.z);
  say(
    spotClear && !landedOnHer && waitedHome > 2 && waitingHome === 'the child' && moved <= 0.01 && !Number.isNaN(landed) && Math.abs(deskTop - drawnOwlTop) <= 0.002 && homing.insideFrames === 0,
    `the child in the owl's desk spot (QA's other major; the spot clear floor while she was away: ${spotClear}): the owl came home and waited ${waitedHome.toFixed(1)} s for '${waitingHome || 'nobody'}' ` +
      `(landed on her: ${landedOnHer}; the child moved ${moved.toFixed(3)} m, 0.01 allowed; three hops under her), and landed ${landed.toFixed(1)} s after she had walked out (to room (${leftTo.x.toFixed(2)}, ${leftTo.z.toFixed(2)})), ` +
      `the top over her spot then ${deskTop.toFixed(3)} m — her head, her desk solid back; ${verdict(homing)}`,
  );

  // 4. Beside her at take-off: the child pressed against her north side, where the flight goes. She
  // rises straight up with her wings folded, no wider than her desk solid, and opens them only a step over
  // the child's head — so she never waits for her, never moves her, never touches her.
  const home2 = watching();
  settle(true, home2, 'flying home');
  child.stand(spot.x, spot.z - (owl.radius + PLAYER_RADIUS + 0.02), 180);
  child.run(0.5);
  const beside = child.room();
  const besideApart = Math.hypot(beside.x - spot.x, beside.z - spot.z);
  const takeOff = watching();
  owl.flyTo(false);
  const flewOff = run(takeOff, 'the owl taking off with the child against her', OWL_FLIGHT_SECONDS + 1, undefined, () => owl.perched);
  const afterBeside = child.room();
  const besideMoved = Math.hypot(afterBeside.x - beside.x, afterBeside.z - beside.z);
  say(
    besideApart < owl.flightRadius + PLAYER_RADIUS && !Number.isNaN(flewOff) && owl.waited === 0 && besideMoved <= 0.01 && takeOff.insideFrames === 0,
    `the child pressed against her at take-off, ${besideApart.toFixed(2)} m north of her middle (her open wings would want ${(owl.flightRadius + PLAYER_RADIUS).toFixed(2)}): ` +
      `she rose with her wings folded until ${OWL_WINGS_OPEN_FROM} of the flight and was on the chair ${flewOff.toFixed(1)} s later, waiting ${owl.waited.toFixed(2)} s; ` +
      `the child moved ${besideMoved.toFixed(3)} m (0.01 allowed); ${verdict(takeOff)}`,
  );

  // 4b. The child waiting at the chair's front as the owl comes to it — QA's own spot, between cushions 4
  // and 5. She comes straight down over the chair, inside its plan, so she lands: a child there is never
  // in her way (on a slanting way down over the rug, a child here held her in the air for good).
  const home2b = watching();
  settle(true, home2b, 'flying home');
  // There the way QA got there: off cushion 5's top, west into the gap between the chair's front and
  // cushions 4 and 5 (a teleport there is put down beside the chair by the put-down rule: no walk out of
  // the gap but over a cushion).
  const qaSpot = { x: 4.0, z: -9.95 };
  standAt(STARTS[1]!);
  const touch = Math.min(1, Math.sqrt(2 * PLAYER_DECELERATION * 0.1) / PLAYER_MAX_SPEED);
  for (let i = 0; i < Math.round(4 / CHILD_DT); i += 1) {
    const here = child.room();
    const left = Math.hypot(qaSpot.x - here.x, qaSpot.z - here.z);
    if (left <= 0.08) break;
    child.step(child.towards(qaSpot.x - here.x, qaSpot.z - here.z, false, left > 0.6 ? 1 : touch));
  }
  child.run(0.5);
  const waiting = child.room();
  const atQaSpot = Math.hypot(waiting.x - qaSpot.x, waiting.z - qaSpot.z) <= 0.15;
  const toWaiting = watching();
  owl.flyTo(false);
  const landedByHer = run(toWaiting, 'the owl coming to the chair with the child at its front', OWL_FLIGHT_SECONDS + 1, undefined, () => owl.perched);
  const waitingMoved = Math.hypot(child.room().x - waiting.x, child.room().z - waiting.z);
  say(
    atQaSpot && !Number.isNaN(landedByHer) && owl.waited === 0 && waitingMoved <= 0.01 && toWaiting.insideFrames === 0,
    `the child waiting at the chair's front at room (${waiting.x.toFixed(2)}, ${waiting.z.toFixed(2)}) — QA's spot (${qaSpot.x}, ${qaSpot.z}): ${atQaSpot ? 'there' : 'NOT THERE'}; the owl came straight down onto the chair and perched ` +
      `${landedByHer.toFixed(1)} s after taking off, waiting ${owl.waited.toFixed(2)} s; the child moved ${waitingMoved.toFixed(3)} m (0.01 allowed); ${verdict(toWaiting)}`,
  );

  // 5. On her head at take-off: home first, then the child hopped onto her head, then asked to fly.
  const home3 = watching();
  settle(true, home3, 'flying home');
  // Up there the way a child gets there: a hop off the desk's top behind the owl. (Put down on her head, she
  // is set on the floor beside: nobody is put down on a person, #1046.)
  child.player.teleportTo(OX + spot.x, LIBRARY_FLOOR_Y + topAt(spot.x, spot.z + 1.5), OZ + spot.z + 1.5, Math.PI);
  camera.snapTo(child.player.position);
  child.run(0.4);
  child.input.pressVirtual('jump');
  for (let i = 0; i < Math.round(1.6 / CHILD_DT); i += 1) {
    const { x, z } = child.room();
    const left = Math.hypot(spot.x - x, spot.z - z);
    child.step(left < 0.06 ? undefined : child.towards(spot.x - x, spot.z - z, false, Math.min(1, left / 0.5)));
  }
  const headFeet = child.player.position.y - LIBRARY_FLOOR_Y; // flat-ok: her feet over the reading room's own flat floor
  const onHead = Math.abs(headFeet - drawnOwlTop) <= 0.02 && !child.player.isAirborne;
  const onHerHead = watching();
  owl.flyTo(false);
  run(onHerHead, 'the owl asked to fly with the child on her head', 3);
  const stayedDown = !owl.airborne && owl.waited >= 2.9;
  const waitingHead = owl.waitingFor;
  // Off her head the way a child goes: a step off its edge, north, onto the floor, and off east along the aisle.
  run(onHerHead, 'the child stepping off her head', 0.4, child.towards(0, -1));
  run(onHerHead, 'the child going off east along the aisle, her pets after her', 1.2, child.towards(1, 0));
  const flewAfter = run(onHerHead, 'the owl taking off once her head is free', OWL_FLIGHT_SECONDS + 8, undefined, () => owl.perched);
  say(
    onHead && stayedDown && onHerHead.waitedFor.has('the child') && !Number.isNaN(flewAfter) && onHerHead.insideFrames === 0,
    `the child hopped off the desk onto her head (her feet at ${headFeet.toFixed(3)} m, her drawn top ${drawnOwlTop.toFixed(3)}: on her head ${onHead}): asked to fly, she stayed down for '${waitingHead || 'nobody'}' (${stayedDown}) ` +
      `(for '${waitingHead || 'nobody'}' at 3 s) and flew once the child stepped off (perched ${flewAfter.toFixed(1)} s later); ${verdict(onHerHead)}`,
  );

  // Home again, the child at the desk's front, for CLOCK.
  const home4 = watching();
  settle(true, home4, 'flying home');
  const between = [home1, toChair2, home2, home2b, home3, home4];
  const merged: Watch = watching();
  for (const watch of between) {
    merged.frames += watch.frames;
    merged.insideFrames += watch.insideFrames;
    if (watch.worst > merged.worst) {
      merged.worst = watch.worst;
      merged.worstAt = watch.worstAt;
    }
    for (const who of watch.waitedFor) merged.waitedFor.add(who);
  }
  say(
    owl.atDesk && !owl.flying && Math.abs(topAt(spot.x, spot.z) - drawnOwlTop) <= 0.002 && merged.insideFrames === 0,
    `and home behind her desk at the end, solid there (${owl.atDesk}); her flights between the scenarios, the child at the desk's front: ${verdict(merged)}`,
  );
  note(
    `NEVER INSIDE HER: ${[toChair, hops, home1, firstOn, toChair2, homing, home2, takeOff, home2b, toWaiting, home3, onHerHead, home4].reduce((sum, watch) => sum + watch.frames, 0)} frames watched ` +
      `(the owl's ${onHer.points} drawn points against the child's cylinder each frame); her chair solid a box ${(owl.perchBox.halfX * 2).toFixed(3)} × ${(owl.perchBox.halfZ * 2).toFixed(3)}, her body on the wing r ${owl.flightRadius.toFixed(3)}, ` +
      `her solids' top ${drawnOwlTop.toFixed(3)} m over her feet; ${child.frames} frames stepped so far`,
  );
}

console.log('\nCLOCK and ABORT — the next story comes STORY_EVERY after the last one, a different book; a fresh visit\'s forty seconds in; and leaving mid-story leaves nobody sitting:');
{
  const owl = library.owl;
  const kids = library.children;
  // The next story. STORY left story time idle at its landing, its clock held at STORY_EVERY (asserted
  // there): let it go where FLIGHT left her, at the desk's front, and wait for the call.
  const told = library.storyTime.told;
  const clockAt = library.storyTime.nextIn;
  const recommended = owl.recommendedBookId;
  library.storyTime.holdClock(false);
  let calledNext = Number.NaN;
  for (let t = 0; t < STORY_EVERY + 5; t += CHILD_DT) {
    child.step();
    if (library.storyPhase !== 'idle') {
      calledNext = t + CHILD_DT;
      break;
    }
  }
  const nextBook = library.storyTime.book;
  say(
    clockAt === STORY_EVERY && Math.abs(calledNext - STORY_EVERY) <= 2 * CHILD_DT,
    `with the clock let go after story ${told}'s landing, the next story is called ${calledNext.toFixed(2)} s on (STORY_EVERY ${STORY_EVERY} s; the clock stood at ${clockAt} s)`,
  );
  // The rule, restated: a different story every time — the recommended book if no story has read it yet,
  // else the first of the owl's order story time may read that no story has; never the one just heard.
  const mayRead = RECOMMENDATION_ORDER.filter(storyTimeMayRead);
  const unheard = (id: string | null): boolean => id !== null && id !== storyHeard?.id && mayRead.some((book) => book.id === id);
  const wantedId = unheard(recommended) ? recommended : (mayRead.find((book) => unheard(book.id))?.id ?? null);
  say(
    !!storyHeard && told === 1 && !!nextBook && nextBook.id === wantedId && nextBook.id !== storyHeard.id,
    `and it reads a different book: '${nextBook?.id ?? 'none'}' after STORY's '${storyHeard?.id ?? 'none'}' (story ${told + 1} of this session; ` +
      `'${wantedId ?? 'none'}' wanted — the owl recommending '${recommended ?? 'nothing'}', which ${recommended !== null && recommended === storyHeard?.id ? 'STORY has read' : 'no story has read'})`,
  );
  // And over whole rounds, which no child stays long enough for here (twelve stories is half an hour):
  // the real StoryTime, driven through its four phases by a stand-in owl that is always free, perched
  // and quiet, with no children — four frames a story. Three owls: one recommending STORY's book all
  // along, one recommending nothing, and one that starts recommending the last book of her order just
  // before the round's last story (so the round ends on it, and the next must not begin with it).
  const lastOfOrder = mayRead[mayRead.length - 1]?.id ?? null;
  const rounds = [
    { what: `recommending '${storyHeard?.id ?? 'none'}' all along`, recommends: (_story: number): string | null => storyHeard?.id ?? null },
    { what: 'recommending nothing', recommends: (_story: number): string | null => null },
    { what: `recommending '${lastOfOrder ?? 'none'}' from story ${mayRead.length}`, recommends: (story: number): string | null => (story >= mayRead.length ? lastOfOrder : null) },
  ].map(({ what, recommends }) => {
    let story = 1;
    const standIn = {
      atDesk: true,
      midScript: false,
      perched: true,
      speaking: false,
      flying: false,
      get recommendedBookId(): string | null {
        return recommends(story);
      },
      tell: (): void => {},
      flyTo: (): void => {},
      sparkleOver: (): void => {},
    };
    const time = new StoryTime(standIn as unknown as LibraryOwl, () => [], () => ({ seated: false, feet: { x: 0, y: 0, z: 0 } }));
    const read: string[] = [];
    for (; story <= mayRead.length + 2; story += 1) {
      time.requestStoryTime();
      time.update(CHILD_DT, true);
      read.push(time.book?.id ?? 'none');
      for (let frame = 0; frame < 3; frame += 1) time.update(CHILD_DT, true);
    }
    const firstRound = read.slice(0, mayRead.length);
    const repeats = read.flatMap((id, i) => (i > 0 && id === read[i - 1] ? [`${i}→${i + 1} '${id}'`] : []));
    const ok =
      new Set(firstRound).size === mayRead.length &&
      mayRead.every((book) => firstRound.includes(book.id)) &&
      repeats.length === 0 &&
      (recommends(1) === null || read[0] === recommends(1)) &&
      time.told === read.length;
    return { what, read, repeats, ok };
  });
  say(
    rounds.every((round) => round.ok),
    `a different story every time, over whole rounds (the real StoryTime, ${mayRead.length + 2} stories each): the first ${mayRead.length} all different and every book story time may read among them, ` +
      `the recommended one first, never the same book twice running — ${rounds.map((round) => `${round.what}: ${round.read.join(' → ')}${round.repeats.length ? ` (TWICE RUNNING: ${round.repeats.join(', ')})` : ''}`).join('; ')}`,
  );
  // A fresh visit: out by the door (which leaves this story mid-gathering) and back in at the desk's front, the clock let go.
  if (!quietly(() => library.requestEnterDoor())) throw new Error('CLOCK: /library-door refused her');
  child.run(0.2);
  child.enter({ x: LIBRARY_DESK_STAND.x, z: LIBRARY_DESK_STAND.z, facing: LIBRARY_DESK_STAND.facing });
  const startsAt = library.storyTime.nextIn;
  let called = Number.NaN;
  for (let t = 0; t < STORY_FIRST_AFTER + 5; t += CHILD_DT) {
    child.step();
    if (library.storyPhase !== 'idle') {
      called = t + CHILD_DT;
      break;
    }
  }
  say(
    startsAt === STORY_FIRST_AFTER && Math.abs(called - STORY_FIRST_AFTER) <= 2 * CHILD_DT,
    `with the clock let go, a fresh visit's first story is called ${called.toFixed(2)} s in (STORY_FIRST_AFTER ${STORY_FIRST_AFTER} s; the clock started at ${startsAt} s)`,
  );
  // Mid-gathering, at least one child sitting: she leaves by the door.
  let anySeated = false;
  for (let t = 0; t < GATHER_TIMEOUT && !anySeated; t += CHILD_DT) {
    child.step();
    anySeated = kids.some((kid) => kid.body.seated && !kid.body.hopping);
  }
  const phaseLeft = library.storyPhase;
  if (!quietly(() => library.requestEnterDoor())) throw new Error('ABORT: /library-door refused her');
  child.run(0.2);
  const deskSolid = !clearOfOwlToo(OX + LIBRARY_LIBRARIAN_SPOT.x, OZ + LIBRARY_LIBRARIAN_SPOT.z, 0.05);
  say(
    anySeated && phaseLeft !== 'idle' && library.storyPhase === 'idle' && kids.every((kid) => !kid.body.seated && kid.driver.mode !== 'seated') &&
      owl.atDesk && !owl.flying && !owl.perched && !owl.speaking && deskSolid && library.storyTime.nextIn === STORY_FIRST_AFTER,
    `left by the door mid-story (it was '${phaseLeft}', a child sitting: ${anySeated}): story time is idle (${library.storyPhase}), ` +
      `nobody left sitting (${kids.map((kid) => `${kid.plan.name} ${kid.body.seated ? 'SEATED' : kid.driver.mode}`).join(', ')}), ` +
      `the owl home behind her desk (at desk ${owl.atDesk}, flying ${owl.flying}, perched ${owl.perched}) and solid there (${deskSolid}), quiet (${!owl.speaking}), ` +
      `the next visit's clock at ${library.storyTime.nextIn} s`,
  );
  // Back in, at the desk's front, the clock held again for whatever comes next.
  library.storyTime.holdClock(true);
  child.enter({ x: LIBRARY_DESK_STAND.x, z: LIBRARY_DESK_STAND.z, facing: LIBRARY_DESK_STAND.facing });
  child.run(0.5);
  note(
    `CLOCK: the next story called ${calledNext.toFixed(2)} s after story ${told}'s landing, reading '${nextBook?.id ?? 'none'}'; a fresh visit's called ${called.toFixed(2)} s in; ` +
      `ABORT left at '${phaseLeft}'; ${child.frames} frames stepped so far`,
  );
}

console.log("\nFOUND FROM THE DESK — every book made the one the owl recommends, in turn: while she says it is glowing, the camera shows it, landscape and on a phone held upright:");
{
  // Each book in turn is made the first unread of the owl's order — every book before it in
  // RECOMMENDATION_ORDER read through `markBookRead`, its own bookmark taken out — so "Say hello!" at the
  // desk's front recommends it by the owl's own rule (`recommendFor`); the store is put back exactly
  // afterwards. The owl's first pick changes whenever a book is added (the order is a seeded shuffle of
  // every book): RECOMMEND measures whichever it is, and this measures all of them, so no pick can pass by
  // being lucky — part 4's beacon passed on part 4's shelf only because its first pick stood in view.
  const collection = gameStore.get().collection as Record<string, CuteThing>;
  const saved = new Map(Object.entries(collection).map(([id, entry]) => [id, { ...entry }]));
  const restore = (): void => {
    for (const id of Object.keys(collection)) if (!saved.has(id)) delete collection[id];
    for (const [id, entry] of saved) collection[id] = { ...entry };
  };
  const recommendedBefore = owl.recommendedBookId;
  untilQuiet(20);
  const rows: { screen: CheckScreen; book: LibraryBook; watch: RecommendWatch; recommended: string | null }[] = [];
  for (const screen of [LAPTOP, PHONE]) {
    camera.resize(screen.width, screen.height);
    RECOMMENDATION_ORDER.forEach((book, k) => {
      restore();
      for (const earlier of RECOMMENDATION_ORDER.slice(0, k)) markBookRead(earlier);
      delete collection[bookCollectionId(book.id)];
      child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
      child.run(0.3);
      owlOffer()[0]?.run();
      const recommended = owl.recommendedBookId;
      rows.push({ screen, book, watch: watchRecommendation(book, screen), recommended });
    });
  }
  camera.resize(SCREEN.width, SCREEN.height);
  restore();
  for (const { screen, book, watch, recommended } of rows) {
    say(
      recommended === book.id && watch.glowFrames > 0 && watch.seenFrames >= watch.glowFrames * 0.8 && watch.childFrames === watch.wholeFrames && watch.bubbleFrames === watch.wholeFrames &&
        (watch.bookFrames === 0 || (watch.arrivedFrames > 0 && watch.centredFrames === watch.arrivedFrames)) &&
        watch.bigFrames >= watch.glowFrames * 0.8 && watch.nameFrames > 0 && watch.nameBubbleFrames === watch.nameFrames &&
        (watch.followedAt === null || watch.homeAfter >= 0),
      `${screen.what} (${screen.width}×${screen.height}): ${watchSays(book, watch)} — 80% wanted; of the ${watch.wholeFrames} frames it held everything, she on the screen on ${watch.childFrames}, ` +
        `the owl's bubble's anchor in shot on ${watch.bubbleFrames} (all wanted); the camera home ${watch.homeAfter >= 0 ? `${watch.homeAfter} frames after` : 'NOT within 2 s of'} her last line` +
        `${recommended === book.id ? '' : ` — SHE RECOMMENDED '${recommended ?? 'nothing'}', NOT '${book.id}': the store was not set as this clause meant`}`,
    );
  }
  const fitted = (what: string): string => {
    const these = rows.filter((row) => row.screen.what === what);
    return `${these.filter((row) => row.watch.shot?.whole === true).length} of ${these.length} ${what}`;
  };
  const zooms = rows.map((row) => row.watch.shot?.zoom ?? Number.NaN).filter(Number.isFinite);
  note(
    `FOUND FROM THE DESK: ${rows.length} recommendations (${BOOKS.length} books × 2 screens); the child, the owl and the book all in one shot on ${fitted(LAPTOP.what)} and ${fitted(PHONE.what)} ` +
      `(the rest the book itself); the glance's zoom ${Math.min(...zooms).toFixed(2)}..${Math.max(...zooms).toFixed(2)}`,
  );
  // Put back as found: the store as it was (above), and her recommendation — the owl's own rule on it.
  child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
  child.run(0.3);
  if (recommendedBefore !== null) {
    owlOffer()[0]?.run();
    untilQuiet(20);
  }
  child.run(1.5);
  note(`FOUND FROM THE DESK: the store put back; the owl recommending '${owl.recommendedBookId ?? 'nothing'}' (before: '${recommendedBefore ?? 'nothing'}'); ${child.frames} frames stepped so far`);
}

/**
 * **STORY CAMERA** — Jim, 24 Oct 2026: *"during story time, I'd like the camera to enter a sequence where it
 * comes down to player-level and goes to over the shoulder camera, with the other children listening and the
 * reader visible"*; and on the first preview, 26 Oct: *"the camera needs to transition as soon as you sit"*, and
 * of the drift it showed, *"I like this effect … I would like this added intentionally"* (`storyCamera.ts`: the
 * exhibit camera's director and solver, from her cushion, solved against the stage as it will be). From each of
 * her two cushions, on a laptop (1280×800) and on a phone held upright (390×844), and once with no story at all,
 * with story time's camera applied as `Game` applies it ({@link glanceFrame}) and the labels resolved every frame
 * as `Game` resolves them:
 *
 * - **it comes down the moment she sits** — arriving on her cushion before the owl has even called, sitting
 *   down once the reading has begun, or sitting with no story at all, never waiting for the first page: the
 *   shot is asked for within {@link ASKED_WITHIN} s of the sit, and once it is solved the camera is down, the
 *   real eye on the solved one, within {@link DOWN_ONCE_SOLVED} s (the ease, and a beat). How long the solve
 *   itself takes is a measure of the machine — its budget is milliseconds of each frame — so it is noted, never
 *   held to a number (on 26 Oct 2026 the same phone case came down 2.2 s after the sit here and 3.2 s on CI);
 * - **the same stage and the same eye whenever she sits**: what the shot is solved against is posed from rest,
 *   never as anyone happened to be — so sitting on the same cushion on the same screen again, at another moment
 *   (before the owl called, once the reading had begun, with no story at all), every part of every stand-in, her
 *   own included, is where it was to a tenth of a millimetre, and the eye and the zoom are the ones chosen
 *   before. (26 Oct 2026: her own body swayed on the clock, and a run of this check that sat her a quarter of a
 *   second sooner — a faster machine's run, its solves done in fewer frames — chose a phone's eye from cushion 3
 *   a metre higher.)
 * - **the owl's flight past the lens** (QA, 26 Oct 2026: from cushion 3 she flew through it) is measured from the
 *   sit until the group settles, from both cushions on both screens — how near her surface comes to the eye
 *   and for how long, the near plane cutting her open, and how much of the screen she covers, by
 *   {@link lensPass}, whose control runs first on each screen — and noted, not yet held to anything;
 * - **the way down** stays in the room's space (over its open top or inside its walls, never through one), no
 *   drawn surface within {@link LENS_REACH} of the lens, and it is smooth: at most {@link TURN_PER_FRAME}° of
 *   turn and {@link FRAME_JUMP} of framing change a frame;
 * - **the camera breathes the whole time it is down** (`core/cameraBreath.ts`, Jim, 26 Oct: *"I like this wobble
 *   and would like this small wobble to apply all of the time"*): from its first held frame, through the
 *   gathering — the owl flying over, the children walking in, which it owes nothing to — and through the
 *   reading (and with no story, while she sits): the story chair's corners and middle move from their own
 *   middles by at least {@link BREATH_FLOOR_PX} and at most {@link BREATH_CEILING_PX}, in each part of the hold
 *   on its own, and never more than {@link BREATH_STEP_PX} in one frame;
 * - **in shot**: every drawn point of the owl and of the three children projects inside the frame, and the
 *   owl's bubble's anchor is on the screen (`IsoCamera.isOnScreen`, the bubble's own test); with no story, every
 *   drawn point of the story chair and of the children's cushions — the stage;
 * - **unoccluded, measured against the real scene** — this check's own instrument, not the solver's: a ray from
 *   the camera's real eye to every 7th drawn point of each (above {@link SHOT_FLOOR_GRAZE}, a sole's own), at
 *   three moments of the reading (the listeners sway), against every opaque mesh drawn in the room, the children
 *   and her own body, never the one being looked at nor what the audience sits on (`storySeats`): **nothing of
 *   the room and nothing of hers hides a single point of any of them**; the owl's head is wholly seen and at
 *   least {@link OWL_SEEN_MIN} of her; every child's head at least {@link HEAD_SEEN_MIN} and every child at
 *   least {@link LISTENER_SEEN_MIN} — the rest is one listener in front of another;
 * - **her page is drawn**: the label manager draws the owl's bubble on every frame of the reading she reads on;
 *   and her cushion offers its 'Get up' chip throughout (`check:labels` measures the chip drawn with it);
 * - **home**: she gets up — the chip, a jump, and `Library.standUp` (a tap's own road, `Game.onTap`) — and
 *   within {@link HOME_WITHIN_CANCEL} s the camera is on the rig again (`poseDistance` 0), at the zoom she had,
 *   orbiting her; or the story ends with her still sitting and it eases home on its own within
 *   {@link HOME_WITHIN_END} s of the last word; and afterwards the stick walks her and the camera follows
 *   her there (nothing is trapped, and nothing of the shot is left behind).
 *
 * The thresholds are this clause's own (never `storyCamera.ts`'s shares, which a check could not fail on):
 * measured on the built room, 24 Oct 2026, the shot shows 84–90% of the owl, her head whole, and 96–100% of
 * every child; from behind the audience at a child's height some of the owl is always behind a listener. The
 * motion thresholds are the screen's, in CSS pixels at the case's own size: half a pixel is a hairline nobody
 * sees move; the breathing as Jim first saw it (the first preview, 26 Oct, before it was named) moved fixed
 * scenery 0.7–2.8 px from its middle and never 0.4 px in a frame; under half a pixel from its middle it is
 * still; six pixels is half a degree of a laptop's lens; and a step of more than a hairline in one frame, among
 * steps a tenth of that, reads as a twitch.
 *
 * Proved red by `LIBRARY_CHECK_MUTATE=no-story-camera` (the shot never comes), `story-camera-stays` (its focus
 * kept after it lets go: home goes red), `story-camera-low` (an eye straight behind her at 2.5 m: the control —
 * the instrument must see the child on cushion 4 in front of the owl), `story-camera-waits` (the camera applied
 * only once the owl reads — its trigger before 26 Oct: down long after she sat, and never with no story),
 * `story-stage-as-it-was` (the stand-ins as they happened to be: her own swaying body, each listener's head
 * where her stride had it — the same stage at every sit goes red), `story-breath-off` (held dead still: under
 * the floor) and `story-breath-wild` (the breath ten times over:
 * over the ceiling).
 */
/** Seconds from her sitting for the shot to be asked for: the frame she sits on, and the next. */
const ASKED_WITHIN = 2 * CHILD_DT;
/** Seconds from the shot's solve landing for the camera to be down and settled: the ease, and a beat. */
const DOWN_ONCE_SOLVED = EXHIBIT_SHOT_EASE_IN + 0.25;
/** Seconds a case waits for the camera to come down before it says it never did. */
const DOWN_GIVE_UP = 20;
/** The breathing: the least and the most fixed scenery moves from its own middle (pixels), and the most in one frame. */
const BREATH_FLOOR_PX = 0.5;
const BREATH_CEILING_PX = 6;
const BREATH_STEP_PX = 0.5;
/** Seconds of a part of the hold the breath is measured over at the least: most of one slow sway. */
const BREATH_LEAST = 3;
/** Seconds of the reading the breathing is watched over, after the three moments of the hold. */
const BREATH_WATCH = 8;
/** Seconds after she gets up for the camera to be home: the cancel ease and a beat. */
const HOME_WITHIN_CANCEL = EXHIBIT_SHOT_EASE_CANCEL + 0.5;
/** Seconds after the last word for it to have eased home on its own: the hold's least time, the ease and a beat. */
const HOME_WITHIN_END = EXHIBIT_SHOT_EASE_OUT + 3;
/** No drawn surface nearer the lens than this on the way down — the lens's near plane is 0.1 m. */
const LENS_REACH = 0.15;
/** Degrees the view may turn in one 60 fps frame, and the share the frame's height may change by — the exhibit camera's. */
const TURN_PER_FRAME = 4;
const FRAME_JUMP = 0.25;
/** The least of the owl the real eye sees, of each child's head, of each child — the rest behind another listener. */
const OWL_SEEN_MIN = 0.7;
const HEAD_SEEN_MIN = 0.8;
const LISTENER_SEEN_MIN = 0.45;
/** Every this-many-th drawn point is measured. */
const STORY_SIGHT_EVERY = 7;

/** One subject's sightlines from the real eye: how many points, how many seen, and what hid the rest. */
interface StorySight {
  points: number;
  seen: number;
  byRoom: number;
  byHer: number;
  first: string;
}
/** Everything opaque drawn in the room, its children and her body, this frame. */
const storyMeshes = (): Mesh[] => {
  const opaque = (material: Material): boolean => material.visible && (!material.transparent || material.opacity >= 0.5) && material.colorWrite !== false;
  const meshes: Mesh[] = [];
  for (const root of [library.roomRoot, library.kidsRoot, child.player.group]) {
    root.updateWorldMatrix(true, true);
    root.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      for (let at: Object3D | null = node; at; at = at.parent) if (!at.visible) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      if (materials.some(opaque)) meshes.push(node);
    });
  }
  return meshes;
};
const inside = (node: Object3D, root: Object3D): boolean => {
  for (let at: Object3D | null = node; at; at = at.parent) if (at === root) return true;
  return false;
};
/** `part` of `subject` from the real eye — see the clause's doc. */
const storySight = (subject: Object3D, part: Object3D, meshes: readonly Mesh[], seats: readonly Object3D[]): StorySight => {
  const eye = camera.camera.position.clone();
  const mine = meshes.filter((mesh) => !inside(mesh, subject) && !seats.some((seat) => inside(mesh, seat)));
  const out: StorySight = { points: 0, seen: 0, byRoom: 0, byHer: 0, first: '' };
  const ray = new Raycaster();
  let k = 0;
  visiblePoints(
    part,
    (point) => {
      if (point.y < LIBRARY_FLOOR_Y + SHOT_FLOOR_GRAZE) return; // flat-ok: the reading room is its own flat space at (-600, -600), off the sphere
      if (k++ % STORY_SIGHT_EVERY !== 0) return;
      out.points += 1;
      const towards = point.clone().sub(eye);
      const distance = towards.length();
      ray.set(eye, towards.normalize());
      ray.near = 0;
      ray.far = distance - 0.01;
      const hit = ray.intersectObjects(mine, false)[0];
      if (!hit) {
        out.seen += 1;
        return;
      }
      const her = inside(hit.object, child.player.group);
      const listener = inside(hit.object, library.kidsRoot) || inside(hit.object, library.owl.handle.root);
      if (her) out.byHer += 1;
      else if (!listener) out.byRoom += 1;
      if (!out.first && !listener) out.first = `(${(point.x - OX).toFixed(2)}, ${(point.y - LIBRARY_FLOOR_Y).toFixed(2)} up, ${(point.z - OZ).toFixed(2)}) behind ${her ? 'HER OWN BODY' : `'${hit.object.name || hit.object.parent?.name || '?'}'`}`; // flat-ok: room-local, the reading room's own flat space
    },
    scene,
  );
  return out;
};
/** The worst of `part`'s drawn points on the screen: the largest |NDC| any reaches (1 is the frame's edge), and how many are behind the eye. */
const storyInShot = (part: Object3D): { worst: number; behind: number } => {
  camera.camera.updateMatrixWorld();
  let worst = 0;
  let behind = 0;
  let k = 0;
  visiblePoints(
    part,
    (point) => {
      if (k++ % STORY_SIGHT_EVERY !== 0) return;
      const v = point.clone().project(camera.camera);
      if (v.z >= 1) behind += 1;
      worst = Math.max(worst, Math.abs(v.x), Math.abs(v.y));
    },
    scene,
  );
  return { worst, behind };
};
const share = (sight: StorySight): number => sight.seen / Math.max(1, sight.points);
/** The share of the frame's area `box` covers through the live camera (the exhibit check's measure). */
const screenShareOf = (box: Box3): number => {
  camera.camera.updateMatrixWorld();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < 8; i += 1) {
    const v = new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera.camera); // flat-ok: a box's corners, in the reading room's own flat space
    minX = Math.min(minX, v.x);
    maxX = Math.max(maxX, v.x);
    minY = Math.min(minY, v.y);
    maxY = Math.max(maxY, v.y);
  }
  const clampN = (v: number): number => Math.max(-1, Math.min(1, v));
  return ((clampN(maxX) - clampN(minX)) / 2) * ((clampN(maxY) - clampN(minY)) / 2);
};

/**
 * **How near a drawn thing comes to the lens this frame, and how much of the screen it covers** — the
 * instrument for the owl's flight past the lens (QA of #736, 26 Oct 2026: from cushion 3 she flew through it,
 * over half a laptop's screen and two-thirds of a phone's for a moment). Of `meshes`, through the live camera:
 *
 * - `nearest`: the least distance from the eye to their surface — each triangle's own closest point, not
 *   only its corners;
 * - `cut`: one of their triangles crosses the lens's near plane inside the frame — she is drawn cut open;
 * - `cover`: the share of the screen they cover — {@link LENS_GRID} rays through it, evenly over its width
 *   and its height, each cast from the lens's near plane on at the meshes as the renderer draws their faces
 *   (a back face only where the material is double-sided), so a wing across a corner covers that corner and
 *   no more, and a body the near plane has cut open covers only what the cut leaves drawn.
 *
 * Its control ({@link lensControl}) runs first, every time.
 */
const LENS_GRID = 600;
/** One part of a story stand-in, as it stands: its name, its world matrix, and whether it is drawn. */
interface StagePart {
  readonly name: string;
  readonly elements: readonly number[];
  readonly visible: boolean;
}
/** A story stage, a list of parts for each stand-in — the owl, each child, then her ({@link StoryStage}). */
const stageParts = (stage: StoryStage): StagePart[][] =>
  [stage.owl, ...stage.children.map((stood) => stood.root), stage.her].map((root) => {
    root.updateMatrixWorld(true);
    const parts: StagePart[] = [];
    root.traverse((node) => parts.push({ name: node.name || node.type, elements: [...node.matrixWorld.elements], visible: node.visible }));
    return parts;
  });
/**
 * How far one stand-in is from how it stood before: the most any element of any part's world matrix moved (a
 * translation's in metres), and the first part that moved more than a tenth of a millimetre — or null when
 * none did, every part shown or hidden as before.
 */
const standInMoved = (now: readonly StagePart[], then: readonly StagePart[]): { most: number; first: string } | null => {
  if (now.length !== then.length) return { most: Infinity, first: `${now.length} parts against ${then.length}` };
  let most = 0;
  let first = '';
  now.forEach((part, i) => {
    const was = then[i]!;
    const off = part.visible !== was.visible ? Infinity : Math.max(...part.elements.map((e, k) => Math.abs(e - was.elements[k]!)));
    if (off > 1e-4 && !first) first = part.visible !== was.visible ? `'${part.name}' shown or hidden` : `'${part.name}'`;
    most = Math.max(most, off);
  });
  return most > 1e-4 ? { most, first } : null;
};
interface LensPass {
  readonly nearest: number;
  readonly cut: boolean;
  readonly cover: number;
  /** The share of the screen they cover as drawn: each covering ray weighted by how opaque the face it meets first is (a faded owl's own share). */
  readonly seen: number;
}
/** `root`'s drawn meshes, as the renderer draws them this frame (`traverseVisible`, a material shown). */
const lensMeshes = (root: Object3D): Mesh[] => {
  const meshes: Mesh[] = [];
  root.updateWorldMatrix(true, true);
  root.traverseVisible((node) => {
    if (!(node instanceof Mesh)) return;
    const materials: Material[] = Array.isArray(node.material) ? node.material : [node.material];
    if (materials.some((material) => material.visible)) meshes.push(node);
  });
  return meshes;
};
const passRay = new Raycaster();
const lensAt = new Vector2();
const lensTriangle = new Triangle();
const lensCorners: readonly Vector3[] = [new Vector3(), new Vector3(), new Vector3()];
const lensView: readonly Vector3[] = [new Vector3(), new Vector3(), new Vector3()];
const lensClosest = new Vector3();
const lensInstance = new Matrix4();
const lensWorld = new Matrix4();
const lensSphere = new Sphere();
/** Does the segment (ax, ay)–(bx, by) reach into the rectangle |x| ≤ w, |y| ≤ h? (Liang–Barsky.) */
const segmentInRect = (ax: number, ay: number, bx: number, by: number, w: number, h: number): boolean => {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  for (const [p, q] of [[-dx, ax + w], [dx, w - ax], [-dy, ay + h], [dy, h - ay]] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
};
const lensPass = (meshes: readonly Mesh[]): LensPass => {
  const lens = camera.camera;
  lens.updateMatrixWorld();
  const eye = new Vector3().setFromMatrixPosition(lens.matrixWorld);
  // The near plane's half-size, from the projection the renderer draws with (zoom and all).
  const halfWidth = lens.near / lens.projectionMatrix.elements[0]!;
  const halfHeight = lens.near / lens.projectionMatrix.elements[5]!;
  let nearest = Infinity;
  let cut = false;
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position') as BufferAttribute | undefined;
    if (!position) continue;
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const instances = mesh instanceof InstancedMesh ? mesh.count : 1;
    for (let n = 0; n < instances; n += 1) {
      if (mesh instanceof InstancedMesh) {
        mesh.getMatrixAt(n, lensInstance);
        lensWorld.multiplyMatrices(mesh.matrixWorld, lensInstance);
      } else {
        lensWorld.copy(mesh.matrixWorld);
      }
      // Nothing of this mesh can be nearer than the best so far, nor reach the near plane: pass it by.
      lensSphere.copy(geometry.boundingSphere!).applyMatrix4(lensWorld);
      const sphereDepth = -lensSphere.center.clone().applyMatrix4(lens.matrixWorldInverse).z;
      if (lensSphere.center.distanceTo(eye) - lensSphere.radius > nearest && sphereDepth - lensSphere.radius > lens.near) continue;
      for (let i = 0; i + 2 < count; i += 3) {
        for (let k = 0; k < 3; k += 1) {
          const corner = lensCorners[k]!.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(lensWorld);
          lensView[k]!.copy(corner).applyMatrix4(lens.matrixWorldInverse);
        }
        lensTriangle.set(lensCorners[0]!, lensCorners[1]!, lensCorners[2]!);
        lensTriangle.closestPointToPoint(eye, lensClosest);
        nearest = Math.min(nearest, lensClosest.distanceTo(eye));
        if (cut) continue;
        // Where the triangle crosses the near plane (depth = near), if it does: is that inside the frame?
        const crossing: [number, number][] = [];
        for (let k = 0; k < 3; k += 1) {
          const from = lensView[k]!;
          const to = lensView[(k + 1) % 3]!;
          const d0 = -from.z - lens.near;
          const d1 = -to.z - lens.near;
          if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) {
            const t = d0 / (d0 - d1);
            crossing.push([from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t]); // flat-ok: the lens's own frame (view space), its y the screen's up
          }
        }
        if (crossing.length === 2 && segmentInRect(crossing[0]![0], crossing[0]![1], crossing[1]![0], crossing[1]![1], halfWidth, halfHeight)) cut = true;
      }
    }
  }
  const columns = Math.max(1, Math.round(Math.sqrt(LENS_GRID * lens.aspect)));
  const rows = Math.max(1, Math.round(LENS_GRID / columns));
  const forward = new Vector3(0, 0, -1).transformDirection(lens.matrixWorld);
  let covered = 0;
  let seen = 0;
  if (meshes.length > 0) {
    for (let r = 0; r < rows; r += 1) {
      for (let q = 0; q < columns; q += 1) {
        lensAt.set(((q + 0.5) / columns) * 2 - 1, ((r + 0.5) / rows) * 2 - 1);
        passRay.setFromCamera(lensAt, lens);
        // From the near plane on, along this ray: what the renderer draws, and nothing it clips.
        passRay.near = lens.near / passRay.ray.direction.dot(forward);
        passRay.far = lens.far;
        const hit = passRay.intersectObjects(meshes as Mesh[], false)[0];
        if (hit) {
          covered += 1;
          const drawn = hit.object as Mesh;
          const material = (Array.isArray(drawn.material) ? drawn.material[hit.face?.materialIndex ?? 0] : drawn.material) as Material | undefined;
          seen += material && material.transparent ? material.opacity : 1;
        }
      }
    }
  }
  return { nearest, cut, cover: covered / (columns * rows), seen: seen / (columns * rows) };
};
/**
 * **The instrument's control** — five things set in front of the live lens, built in its own frame, whose
 * answers are known without it: a sheet two metres off over the screen's left half (just past the middle),
 * covering exactly the rays left of its edge, two metres from the eye and not cut; the same sheet behind the
 * eye, covering nothing; a ball round the eye, single-sided, so the renderer draws none of it from inside
 * (nothing covered) and double-sided (all of it covered), never cut — its crossing of the near plane is
 * outside the frame; and a strip under the eye through the near plane inside the frame, cut. Returns what
 * it got wrong.
 */
const lensControl = (): string[] => {
  const lens = camera.camera;
  lens.updateMatrixWorld();
  const tanX = 1 / lens.projectionMatrix.elements[0]!;
  const tanY = 1 / lens.projectionMatrix.elements[5]!;
  // Each built in the lens's own frame and carried by its matrix: a vertex is stored in 32 bits, which at the
  // reading room's (−600, −600) is 61 µm, and the control's answers are exact.
  const inLens = (mesh: Mesh): Mesh => {
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(lens.matrixWorld);
    mesh.matrixWorld.copy(lens.matrixWorld);
    return mesh;
  };
  const sheet = (corners: readonly (readonly [number, number, number])[], side: Side): Mesh => {
    const [a, b, c, d] = corners.map(([x, y, z]) => new Vector3(x, y, z)) as [Vector3, Vector3, Vector3, Vector3];
    return inLens(new Mesh(new BufferGeometry().setFromPoints([a, b, c, a, c, d]), new MeshBasicMaterial({ side })));
  };
  const ball = (side: Side): Mesh => inLens(new Mesh(new SphereGeometry(0.3, 24, 12), new MeshBasicMaterial({ side })));
  const D = 2;
  const EDGE = 0.013; // the sheet's right edge, in the screen's own −1..1: between two columns of rays
  const columns = Math.max(1, Math.round(Math.sqrt(LENS_GRID * lens.aspect)));
  let leftOfEdge = 0;
  for (let q = 0; q < columns; q += 1) if (((q + 0.5) / columns) * 2 - 1 < EDGE) leftOfEdge += 1;
  const half = (z: number): readonly (readonly [number, number, number])[] => [
    [-1.5 * D * tanX, -1.5 * D * tanY, z],
    [EDGE * D * tanX, -1.5 * D * tanY, z],
    [EDGE * D * tanX, 1.5 * D * tanY, z],
    [-1.5 * D * tanX, 1.5 * D * tanY, z],
  ];
  const hw = lens.near * tanX;
  const hh = lens.near * tanY;
  const strip: readonly (readonly [number, number, number])[] = [
    [-hw / 2, -hh / 2, -0.05],
    [hw / 2, -hh / 2, -0.05],
    [hw / 2, -hh / 2, -0.5],
    [-hw / 2, -hh / 2, -0.5],
  ];
  const wrong: string[] = [];
  const expect = (what: string, pass: LensPass, cover: number, nearest: readonly [number, number], cut: boolean, seen = cover): void => {
    const ok = Math.abs(pass.cover - cover) < 1e-9 && Math.abs(pass.seen - seen) < 1e-9 && pass.nearest >= nearest[0] && pass.nearest <= nearest[1] && pass.cut === cut;
    if (!ok) wrong.push(`${what}: covered ${(pass.cover * 100).toFixed(1)}% (${(cover * 100).toFixed(1)}% wanted), seen ${(pass.seen * 100).toFixed(1)}% (${(seen * 100).toFixed(1)}%), nearest ${pass.nearest.toFixed(4)} m (${nearest[0].toFixed(4)}–${nearest[1].toFixed(4)}), cut ${pass.cut} (${cut})`);
  };
  const MM = 1e-4; // a tenth of a millimetre
  expect('the sheet over the left half', lensPass([sheet(half(-D), DoubleSide)]), leftOfEdge / columns, [D - MM, D + MM], false);
  expect('the sheet behind the eye', lensPass([sheet(half(D), DoubleSide)]), 0, [D - MM, D + MM], false);
  const glass = sheet(half(-D), DoubleSide);
  (glass.material as MeshBasicMaterial).transparent = true;
  (glass.material as MeshBasicMaterial).opacity = 0.25;
  expect('the same sheet a quarter opaque', lensPass([glass]), leftOfEdge / columns, [D - MM, D + MM], false, (0.25 * leftOfEdge) / columns);
  expect('the single-sided ball round the eye', lensPass([ball(FrontSide)]), 0, [0.28, 0.3 + MM], false);
  expect('the double-sided ball round the eye', lensPass([ball(DoubleSide)]), 1, [0.28, 0.3 + MM], false);
  const stripNearest = Math.hypot(hh / 2, 0.05);
  const strip1 = lensPass([sheet(strip, DoubleSide)]);
  expect('the strip through the near plane', strip1, strip1.cover > 0 ? strip1.cover : 1e-9, [stripNearest - MM, stripNearest + MM], true);
  return wrong;
};
/**
 * **The owl's fade at the lens** (`owlLensFade.ts`), applied as `Game.tick` applies it: just before her frame is
 * read as drawn, from the drawing eye, and undone straight after. `owl-no-fade` takes it away.
 */
const owlFade = new OwlLensFade(library.owl);
/** The most of the screen the faded owl may cover as drawn, on any frame: a corner glimpsed, never the screen. */
const OWL_SEEN_COVER_MAX = 0.1;
/** The most her fade may change in one 60 fps frame: a fade, never a blink. */
const OWL_FADE_STEP = 0.2;

console.log("\nSTORY CAMERA — while the owl reads, the camera comes down over her shoulder to the owl and the children listening, from either cushion, on a laptop and a phone, and goes home when she gets up or the story ends:");
{
  const owl = library.owl;
  const kids = library.children;
  const player = child.player;
  const story = storyCamera;
  if (!story) throw new Error('STORY CAMERA: the story camera was never built');
  if (mutating('no-story-camera')) note('the story camera NOT WIRED on purpose — this run must go red');
  if (mutating('story-breath-off')) {
    note("the camera's breath STILL on purpose (`IsoCamera.breath`) — this run must go red");
    camera.breath = STILL_BREATH;
  }
  if (mutating('story-breath-wild')) {
    note("the camera's breath TEN TIMES OVER on purpose (`IsoCamera.breath`) — this run must go red");
    camera.breath = (seconds, out) => {
      cameraBreath(seconds, out);
      return Object.assign(out, { yawDegrees: out.yawDegrees * 10, pitchDegrees: out.pitchDegrees * 10, reach: out.reach * 10 });
    };
  }
  const fading = !mutating('owl-no-fade');
  if (!fading) note('the owl NEVER FADES at the lens, on purpose — this run must go red');
  if (mutating('story-camera-stays')) note("the story camera's focus KEPT after it lets go, on purpose — this run must go red");
  if (mutating('story-camera-low')) note('the story camera AIMED LOW, straight behind her at 2.5 m, on purpose — this run must go red');
  if (mutating('story-stage-as-it-was')) {
    note("the story camera's stand-ins AS THEY HAPPENED TO BE, on purpose (her own swaying body; each listener's head where her stride had it) — this run must go red");
    const built = story.stageFor.bind(story);
    story.stageFor = (her) => {
      const stage = built(her);
      stage.children.forEach((stood, i) => {
        stood.head.position.y = kids[i]!.model.head.position.y;
        stood.root.updateMatrixWorld(true);
      });
      return { ...stage, her: her.model.root };
    };
  }
  // Dressed as the `/library?sit=` link dresses a profile with no save (`main.ts`: `defaultCharacterChoice()`):
  // its hat on her head, drawn as `WornHat` draws one and counted in her height (`Player.topHeight`), so the
  // solve and this clause's instrument both have it in front of them. Bare-headed, this clause once chose a
  // different eye from cushion 3 than the game did, and never met the eyes the game turns down for her hat.
  const dressedIn = defaultCharacterChoice().hat;
  // The catalogue's own model for it, by id — exactly what `WornHat.sync` hangs on her head.
  const hat = dressedIn ? (shopItem(dressedIn.id)?.model() ?? null) : null;
  if (hat) {
    player.model.hatAnchor.add(hat.root);
    player.model.setHatWorn(true);
    // `Player` reads only the height of what `WornHat` draws (`labelTopHeight`); the store is left alone.
    player.wornHat = { hatHeight: hat.height } as unknown as WornHat;
  }
  note(`she wears ${dressedIn && hat ? `${dressedIn.id}, ${hat.height.toFixed(2)} m tall, as a profile with no save does — ${player.topHeight.toFixed(2)} m to its top` : 'no hat: the default character has none'}`);
  const seats = storySeats(library);
  /** How she gets up, or that she does not and the story ends under her. */
  type Up = 'chip' | 'jump' | 'standUp' | 'story ends';
  const cases: { seat: (typeof LIBRARY_PLAYER_SEATS)[number]; screen: { width: number; height: number; what: string }; up: Up; sitsLate: boolean; story: boolean }[] = [
    { seat: LIBRARY_PLAYER_SEATS[0], screen: { width: 1280, height: 800, what: 'a laptop' }, up: 'chip', sitsLate: false, story: true },
    { seat: LIBRARY_PLAYER_SEATS[1], screen: { width: 1280, height: 800, what: 'a laptop' }, up: 'chip', sitsLate: false, story: true },
    { seat: LIBRARY_PLAYER_SEATS[1], screen: { width: 1280, height: 800, what: 'a laptop' }, up: 'jump', sitsLate: true, story: true },
    { seat: LIBRARY_PLAYER_SEATS[0], screen: { width: 390, height: 844, what: 'a phone held upright' }, up: 'standUp', sitsLate: false, story: true },
    { seat: LIBRARY_PLAYER_SEATS[1], screen: { width: 390, height: 844, what: 'a phone held upright' }, up: 'story ends', sitsLate: false, story: true },
    { seat: LIBRARY_PLAYER_SEATS[0], screen: { width: 1280, height: 800, what: 'a laptop' }, up: 'chip', sitsLate: false, story: false },
  ];
  /** Fixed scenery to watch move on the screen: the story chair's box corners and its middle (it never moves). */
  const chairPiece = library.furniture(LIBRARY_STORY_CHAIR.id);
  if (!chairPiece) throw new Error('STORY CAMERA: no story chair to watch');
  const chairBox = new Box3().setFromObject(chairPiece);
  const fixed = [
    ...Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? chairBox.max.x : chairBox.min.x, i & 2 ? chairBox.max.y : chairBox.min.y, i & 4 ? chairBox.max.z : chairBox.min.z)), // flat-ok: a box's corners, in the reading room's own flat space
    chairBox.getCenter(new Vector3()),
  ];
  /**
   * **The same stage, and the same eye, whenever she sits** — what each cushion and screen was solved against
   * the first time, each stand-in's every part as a world matrix ({@link stagePrint}), and the eye it chose: a
   * later sit from the same cushion on the same screen must have both again, to the tenth of a millimetre.
   */
  const solvedBefore = new Map<string, { label: string; parts: StagePart[][]; eye: Vector3; zoom: number }>();
  const controlled = new Set<string>();
  for (const { seat, screen, up, sitsLate, story: told } of cases) {
    const label = `${seat}, ${screen.what} (${screen.width}×${screen.height})${sitsLate ? ', sitting down once the reading has begun' : ''}${told ? '' : ', with no story'}`;
    camera.resize(screen.width, screen.height);
    const view = { camera: camera.camera, width: screen.width, height: screen.height };
    const frame = (steer?: Steer): void => {
      child.step(steer);
      world.labels.resolve(view, CHILD_DT);
    };
    /** Where the fixed scenery is on the screen this frame, in CSS pixels at this case's size. */
    const onScreen = (): [number, number][] => {
      camera.camera.updateMatrixWorld();
      return fixed.map((point) => {
        const v = point.clone().project(camera.camera);
        return [((v.x + 1) / 2) * screen.width, ((1 - v.y) / 2) * screen.height];
      });
    };
    /** The most any fixed point is from where it was in `then`. */
    const moved = (now: readonly [number, number][], then: readonly [number, number][]): number => Math.max(...now.map((p, i) => Math.hypot(p[0] - then[i]![0], p[1] - then[i]![1])));
    /**
     * **The owl's flight past the lens** (QA of #736, 26 Oct 2026: from cushion 3 she flew straight through it),
     * by {@link lensPass}, every frame from the sit until the group settles: noted, never asserted — what is to
     * be done about it is Jim's to choose (fade her when she is close, wait for her to land, or fly her another
     * way), and this is what whichever he picks will be held to.
     */
    const owlPass = { clock: 0, nearest: Infinity, nearestAt: Number.NaN, within1: 0, within05: 0, within025: 0, cut: 0, cover: 0, coverAt: Number.NaN, overQuarter: 0, overHalf: 0, seen: 0, seenAt: Number.NaN, faded: 0, least: 1, step: 0, alpha: 1 };
    const owlWatch = (): void => {
      owlPass.clock += CHILD_DT;
      // Her shape, whole — what she would cover with no fade — and then as drawn, faded.
      const pass = lensPass(lensMeshes(owl.handle.root));
      const alpha = fading ? owlFade.apply(camera.camera.getWorldPosition(new Vector3())) : 1;
      const drawn = fading ? lensPass(lensMeshes(owl.handle.root)) : pass;
      if (fading) owlFade.restore();
      owlPass.step = Math.max(owlPass.step, Math.abs(alpha - owlPass.alpha));
      owlPass.alpha = alpha;
      owlPass.least = Math.min(owlPass.least, alpha);
      if (alpha < 1) owlPass.faded += CHILD_DT;
      if (drawn.seen > owlPass.seen) {
        owlPass.seen = drawn.seen;
        owlPass.seenAt = owlPass.clock;
      }
      if (pass.nearest < owlPass.nearest) {
        owlPass.nearest = pass.nearest;
        owlPass.nearestAt = owlPass.clock;
      }
      if (pass.nearest < 1) owlPass.within1 += CHILD_DT;
      if (pass.nearest < 0.5) owlPass.within05 += CHILD_DT;
      if (pass.nearest < 0.25) owlPass.within025 += CHILD_DT;
      if (pass.cut) owlPass.cut += CHILD_DT;
      if (pass.cover > owlPass.cover) {
        owlPass.cover = pass.cover;
        owlPass.coverAt = owlPass.clock;
      }
      if (pass.cover > 0.25) owlPass.overQuarter += CHILD_DT;
      if (pass.cover > 0.5) owlPass.overHalf += CHILD_DT;
    };
    // The instrument's control, once on each screen: the lens is this case's.
    if (!controlled.has(`${screen.width}×${screen.height}`)) {
      controlled.add(`${screen.width}×${screen.height}`);
      const wrong = lensControl();
      say(
        wrong.length === 0,
        `the owl-past-the-lens instrument's control on ${screen.what} (${screen.width}×${screen.height}): a sheet over the left half of the screen, the same sheet behind the eye, a ball round the eye one-sided and two-sided, and a strip through the near plane, each read as built` +
          `${wrong.length ? ` — WRONG: ${wrong.join('; ')}` : ''}`,
      );
    }
    const cushion = libraryCushion(seat);
    // Out and in again, so each case starts from a fresh visit with story time idle (the door abandons any story).
    if (library.playerIsInside && !quietly(() => library.requestEnterDoor())) throw new Error(`STORY CAMERA ${label}: /library-door refused her`);
    child.run(0.3);
    const zoomBefore = camera.targetZoom;
    if (sitsLate) {
      // Stood beside her cushion, she asks for a story, and sits down only once the owl has begun to read.
      child.enter({ x: cushion.at.x, z: cushion.at.z + 1.2, facing: libraryFacingStoryChair(cushion.at) });
      child.run(0.5);
      library.requestStoryTime();
      let wait = 0;
      while (library.storyPhase !== 'reading' && wait < GATHER_TIMEOUT + 20) {
        frame();
        wait += CHILD_DT;
      }
      // Onto the cushion's top, and the Sit chip: the reading has begun, so the shot comes from this moment.
      child.run(1);
      player.teleportTo(OX + cushion.at.x, LIBRARY_FLOOR_Y + libraryCushionSize().top, OZ + cushion.at.z, (libraryFacingStoryChair(cushion.at) * Math.PI) / 180);
      child.run(0.3);
      library
        .interactZones()
        .find((zone) => zone.id === `library-sit:${seat}`)
        ?.actions?.()
        .find((action) => action.id === PRIMARY_ACTION)
        ?.run();
    } else {
      // The `/library?sit=` road: she arrives sitting on it — and the `&story=now` road asks for a story at once.
      if (!quietly(() => library.requestEnter(undefined, seat))) throw new Error(`STORY CAMERA ${label}: requestEnter refused her`);
      camera.snapTo(player.position);
      if (told) library.requestStoryTime();
    }
    const satDuring = library.playerIsSeated ? library.storyPhase : 'NOT SITTING';
    // Down: watched every frame from the sit until the shot holds and the real eye is on the solved one.
    const faults: string[] = [];
    let worstTurn = 0;
    let worstJump = 0;
    const lastDir = camera.camera.getWorldDirection(new Vector3());
    const halfHeight = (): number => Math.tan((camera.camera.fov * Math.PI) / 360) * camera.camera.position.distanceTo(camera.focusPoint);
    let lastHalf = halfHeight();
    const lens = storyMeshes();
    const lensRay = new Raycaster();
    const watch = (): void => {
      const eye = camera.camera.position;
      if (!eyeInHallSpace(eye, LIBRARY_SHOT_ROOM)) faults.push(`the eye outside the room below its wall tops at (${(eye.x - OX).toFixed(2)}, ${(eye.y - LIBRARY_FLOOR_Y).toFixed(2)}, ${(eye.z - OZ).toFixed(2)})`); // flat-ok: room-local, the reading room's own flat space
      for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) { // flat-ok: the six axes, in the reading room's own flat space
        lensRay.set(eye, new Vector3(...d));
        lensRay.near = 0;
        lensRay.far = LENS_REACH;
        const hit = lensRay.intersectObjects(lens, false)[0];
        if (hit) faults.push(`'${hit.object.name || '?'}' within ${LENS_REACH} m of the lens at (${(eye.x - OX).toFixed(2)}, ${(eye.y - LIBRARY_FLOOR_Y).toFixed(2)}, ${(eye.z - OZ).toFixed(2)})`); // flat-ok: room-local
      }
      const dir = camera.camera.getWorldDirection(new Vector3());
      worstTurn = Math.max(worstTurn, (dir.angleTo(lastDir) * 180) / Math.PI);
      lastDir.copy(dir);
      const half = halfHeight();
      worstJump = Math.max(worstJump, Math.abs(half - lastHalf) / Math.max(lastHalf, 1e-6));
      lastHalf = half;
    };
    let down = 0;
    let askedAt = Number.NaN;
    let landedAt = Number.NaN;
    const settled = (): boolean => story.state === 'hold' && !!story.shot && camera.camera.position.distanceTo(story.shot.eye) <= 0.05;
    while (!settled() && down < DOWN_GIVE_UP) {
      frame();
      watch();
      owlWatch();
      down += CHILD_DT;
      if (Number.isNaN(askedAt) && (story.solving || story.state === 'in' || story.state === 'hold')) askedAt = down;
      if (Number.isNaN(landedAt) && (story.state === 'in' || story.state === 'hold')) landedAt = down;
    }
    const shot = story.shot;
    say(
      satDuring !== 'NOT SITTING' && settled() && askedAt <= ASKED_WITHIN && down - landedAt <= DOWN_ONCE_SOLVED,
      `${label}: she sat (story time ${satDuring}) and the camera came down over her shoulder — the shot asked for ${Number.isNaN(askedAt) ? 'NEVER' : `${askedAt.toFixed(3)} s`} after ` +
        `(${ASKED_WITHIN.toFixed(3)} allowed), solved ${Number.isNaN(landedAt) ? 'NEVER' : `${(landedAt - askedAt).toFixed(2)} s`} later, and down ${Number.isNaN(landedAt) ? '—' : `${(down - landedAt).toFixed(2)} s`} after that ` +
        `(${DOWN_ONCE_SOLVED.toFixed(2)} allowed): ${down.toFixed(2)} s from the sit to holding (${story.state}, the real eye ${shot ? camera.camera.position.distanceTo(shot.eye).toFixed(3) : '?'} m from the solved one)` +
        `${satDuring === 'NOT SITTING' ? ' — SHE WAS NOT SITTING' : ''}`,
    );
    const eye = camera.camera.position.clone();
    const back = Math.hypot(eye.x - player.position.x, eye.z - player.position.z);
    note(
      `STORY CAMERA ${label}: eye at room (${(eye.x - OX).toFixed(2)}, ${(eye.y - LIBRARY_FLOOR_Y).toFixed(2)} up, ${(eye.z - OZ).toFixed(2)}), ${back.toFixed(2)} m from her across the floor, ` + // flat-ok: room-local
        `yaw ${shot?.yawDegrees.toFixed(0) ?? '?'}° pitch ${shot?.pitchDegrees.toFixed(0) ?? '?'}° zoom ${shot?.zoom.toFixed(2) ?? '?'}; candidate ${shot?.tried ?? '?'}; unsolved so far ${story.unsolved}`,
    );
    if (story.stage && shot) {
      const where = `${seat}|${screen.width}×${screen.height}`;
      const parts = stageParts(story.stage);
      const first = solvedBefore.get(where);
      if (!first) {
        solvedBefore.set(where, { label, parts, eye: shot.eye.clone(), zoom: shot.zoom });
      } else {
        const names = ['the owl', ...kids.map((kid) => kid.plan.name), 'her'];
        const off = parts
          .map((standIn, i) => {
            const moved = first.parts[i] ? standInMoved(standIn, first.parts[i]!) : { most: Infinity, first: 'missing before' };
            return moved ? `${names[i] ?? `stand-in ${i}`} (from ${moved.first}, by ${moved.most.toFixed(4)})` : null;
          })
          .filter((name): name is string => name !== null);
        const eyeOff = shot.eye.distanceTo(first.eye);
        say(
          off.length === 0 && parts.length === first.parts.length && eyeOff < 1e-4 && Math.abs(shot.zoom - first.zoom) < 1e-6,
          `  the same stage and the same eye as when she sat here before (${first.label}): every part of the owl, the ${kids.length} children and her stood in alike to a tenth of a millimetre` +
            `${off.length ? ` — NOT ${off.join(', ')}` : ''}; the eye ${(eyeOff * 1000).toFixed(1)} mm from that one, zoom ${shot.zoom.toFixed(6)} (${first.zoom.toFixed(6)})`,
        );
      }
    }
    say(
      faults.length === 0 && worstTurn <= TURN_PER_FRAME && worstJump <= FRAME_JUMP,
      `  the way down: in the room's space with nothing within ${LENS_REACH} m of the lens on every frame${faults.length ? ` — ${faults.length} faults, first: ${faults[0]}` : ''}; ` +
        `smooth, at most ${worstTurn.toFixed(2)}° of turn and ${(worstJump * 100).toFixed(1)}% of framing change in a frame (${TURN_PER_FRAME}° and ${FRAME_JUMP * 100}% allowed)`,
    );
    // Down: the fixed scenery on the screen every frame from here — through the gathering (the owl flying over,
    // the children walking in) until the owl reads from her perch with every child on her cushion, this clause's
    // own reading of the room; or, with no story, for six seconds.
    const groupSettled = (): boolean => library.storyPhase === 'reading' && owl.perched && kids.every((kid) => kid.body.seated && !kid.body.hopping);
    /** Each fixed point's largest distance from its own middle over `frames`, in pixels. */
    const swayOf = (frames: readonly [number, number][][]): number => {
      let most = 0;
      for (let k = 0; k < fixed.length && frames.length > 0; k += 1) {
        const mx = frames.reduce((sum, at) => sum + at[k]![0], 0) / frames.length;
        const my = frames.reduce((sum, at) => sum + at[k]![1], 0) / frames.length;
        for (const at of frames) most = Math.max(most, Math.hypot(at[k]![0] - mx, at[k]![1] - my));
      }
      return most;
    };
    const gathering: [number, number][][] = [onScreen()];
    let previous = gathering[0]!;
    let worstStep = 0;
    let heldFor = 0;
    while (told ? !groupSettled() && heldFor < GATHER_TIMEOUT + 20 : heldFor < 6) {
      frame();
      heldFor += CHILD_DT;
      owlWatch();
      const now = onScreen();
      worstStep = Math.max(worstStep, moved(now, previous));
      previous = now;
      gathering.push(now);
    }
    const gatheringSway = swayOf(gathering);
    if (told) {
      note(
        `STORY CAMERA ${label}: the owl's flight past the lens, from the sit until the group settled (${owlPass.clock.toFixed(1)} s; the camera down at ${down.toFixed(1)} s): ` +
          `nearest ${owlPass.nearest.toFixed(2)} m from the eye, ${owlPass.nearestAt.toFixed(2)} s after the sit; within 1 m of it for ${owlPass.within1.toFixed(2)} s, ` +
          `half a metre for ${owlPass.within05.toFixed(2)} s, a quarter for ${owlPass.within025.toFixed(2)} s; cut open by the lens's near plane (${camera.camera.near} m) for ${owlPass.cut.toFixed(2)} s; ` +
          `her shape covered at most ${(owlPass.cover * 100).toFixed(0)}% of the screen${Number.isNaN(owlPass.coverAt) ? '' : ` (${owlPass.coverAt.toFixed(2)} s after the sit)`}, over a quarter of it for ${owlPass.overQuarter.toFixed(2)} s and over half for ${owlPass.overHalf.toFixed(2)} s`,
      );
      say(
        owlPass.seen <= OWL_SEEN_COVER_MAX && owlPass.step <= OWL_FADE_STEP && owlPass.alpha === 1,
        `  the owl never covers the screen as she flies past the lens: at most ${(owlPass.seen * 100).toFixed(1)}% of it as drawn` +
          `${Number.isNaN(owlPass.seenAt) ? '' : ` (${owlPass.seenAt.toFixed(2)} s after the sit)`} (${OWL_SEEN_COVER_MAX * 100}% allowed; her shape's ${(owlPass.cover * 100).toFixed(0)}%); ` +
          `faded for ${owlPass.faded.toFixed(2)} s, down to ${(owlPass.least * 100).toFixed(0)}%, at most ${(owlPass.step * 100).toFixed(1)}% a frame (${OWL_FADE_STEP * 100}% allowed), and whole again once settled (${(owlPass.alpha * 100).toFixed(0)}%)` +
          `${fading ? '' : ' — THE FADE IS OFF'}`,
      );
    }
    const what = told ? (sitsLate ? 'before she sat' : 'through the gathering — the owl calling and flying over, the children walking in') : 'with no story';
    if (gathering.length * CHILD_DT >= BREATH_LEAST) {
      say(
        gatheringSway >= BREATH_FLOOR_PX && gatheringSway <= BREATH_CEILING_PX && worstStep <= BREATH_STEP_PX && story.state === 'hold',
        `  the camera breathes ${what}: over ${(gathering.length * CHILD_DT).toFixed(1)} s the story chair swayed ${gatheringSway.toFixed(2)} px from its middle ` +
          `(${BREATH_FLOOR_PX}–${BREATH_CEILING_PX} wanted), never more than ${worstStep.toFixed(3)} px in a frame (${BREATH_STEP_PX} allowed)` +
          `${story.state === 'hold' ? '' : ` — THE SHOT IS ${story.state.toUpperCase()}`}${told && !groupSettled() ? ` — THE GROUP NEVER SETTLED (story time ${library.storyPhase})` : ''}`,
      );
    } else {
      note(`STORY CAMERA ${label}: the gathering lasted ${(gathering.length * CHILD_DT).toFixed(1)} s from the shot's arrival (${what}); its breath is measured with the reading's`);
    }
    if (!told) {
      // The stage, with nobody on it: the chair and the children's cushions, every drawn point in the frame.
      const stage = [chairPiece, ...kids.map((kid) => library.furniture(kid.plan.seat)).filter((piece): piece is Object3D => !!piece)];
      const shown = stage.map((piece) => storyInShot(piece));
      say(
        shown.length === 4 && shown.every((s) => s.worst <= 1 && s.behind === 0),
        `  the stage in shot with no story: the story chair and the children's ${shown.length - 1} cushions, every drawn point inside the frame (out to ${Math.max(...shown.map((s) => s.worst)).toFixed(2)}; 1 is the frame's edge)`,
      );
    }
    if (told) {
    // The hold: three moments, a second apart, the listeners swaying — and the fixed scenery on the screen, every frame.
    const breath: [number, number][][] = [];
    const breathe = (): void => {
      const now = onScreen();
      worstStep = Math.max(worstStep, moved(now, previous));
      previous = now;
      breath.push(now);
    };
    const subjects = [
      { name: 'the owl', root: owl.handle.root, head: owl.handle.head },
      ...kids.map((kid) => ({ name: kid.plan.name, root: kid.model.root as Object3D, head: kid.model.head as Object3D })),
    ];
    const worst = subjects.map(() => ({ whole: 1, head: 1, byRoom: 0, byHer: 0, first: '', inShot: 0, behind: 0, points: 0, headPoints: 0 }));
    let bubbleFrames = 0;
    let bubbleDrawn = 0;
    let anchorOff = 0;
    let chipOffered = 0;
    let herShare = 0;
    let fadedReading = 0;
    for (let moment = 0; moment < 3; moment += 1) {
      const meshes = storyMeshes();
      subjects.forEach((subject, i) => {
        const whole = storySight(subject.root, subject.root, meshes, seats);
        const head = storySight(subject.root, subject.head, meshes, seats);
        const shown = storyInShot(subject.root);
        const w = worst[i]!;
        w.whole = Math.min(w.whole, share(whole));
        w.head = Math.min(w.head, share(head));
        w.byRoom += whole.byRoom + head.byRoom;
        w.byHer += whole.byHer + head.byHer;
        w.first ||= whole.first || head.first;
        w.inShot = Math.max(w.inShot, shown.worst);
        w.behind += shown.behind;
        w.points = whole.points;
        w.headPoints = head.points;
      });
      const her = herBodyBox(player.position, player.topHeight);
      herShare = Math.max(herShare, screenShareOf(her));
      for (let i = 0; i < 60; i += 1) {
        frame();
        breathe();
        if (owlFade.alphaFor(camera.camera.getWorldPosition(new Vector3())) < 1) fadedReading += 1;
        if (owl.speaking && library.storyPhase === 'reading') {
          bubbleFrames += 1;
          if (owl.bubble.sprite.visible) bubbleDrawn += 1;
          if (!camera.isOnScreen(owl.bubble.worldAnchor())) anchorOff += 1;
        }
        const offer = library.interactZones().find((zone) => zone.id === `library-sit:${seat}`)?.actions?.() ?? [];
        if (offer.length === 1 && offer[0]?.id === 'get-up' && offer[0].label === LIBRARY_CHIPS.getUp) chipOffered += 1;
      }
    }
    say(
      worst.every((w) => w.inShot <= 1 && w.behind === 0),
      `  in shot: every drawn point of the owl and the three children inside the frame (${subjects.map((subject, i) => `${subject.name} out to ${worst[i]!.inShot.toFixed(2)}`).join(', ')}; 1 is the frame's edge)` +
        `${worst.some((w) => w.behind > 0) ? ' — SOME BEHIND THE EYE' : ''}`,
    );
    say(
      worst.every((w) => w.byRoom === 0 && w.byHer === 0),
      `  nothing of the room and nothing of hers hides any of them (from the real eye, at three moments: ${subjects.map((subject, i) => `${subject.name} ${worst[i]!.byRoom} by the room, ${worst[i]!.byHer} by her`).join('; ')})` +
        `${worst.find((w) => w.first)?.first ? ` — e.g. ${worst.find((w) => w.first)!.first}` : ''}`,
    );
    say(
      worst[0]!.head === 1 && worst[0]!.whole >= OWL_SEEN_MIN,
      `  the reader: the owl's head wholly seen (${Math.round(worst[0]!.head * 100)}% of ${worst[0]!.headPoints} points, at its least) and ${Math.round(worst[0]!.whole * 100)}% of her (${OWL_SEEN_MIN * 100}% wanted; ${worst[0]!.points} points)`,
    );
    say(
      worst.slice(1).every((w) => w.head >= HEAD_SEEN_MIN && w.whole >= LISTENER_SEEN_MIN),
      `  the children listening: ${subjects.slice(1).map((subject, i) => `${subject.name} ${Math.round(worst[i + 1]!.whole * 100)}% (head ${Math.round(worst[i + 1]!.head * 100)}%)`).join(', ')} ` +
        `at their least (each ${LISTENER_SEEN_MIN * 100}%, each head ${HEAD_SEEN_MIN * 100}% wanted — the rest one listener in front of another)`,
    );
    say(
      bubbleFrames > 0 && bubbleDrawn === bubbleFrames && anchorOff === 0 && chipOffered === 180,
      `  her page is drawn: the owl's bubble on ${bubbleDrawn} of the ${bubbleFrames} frames she read on, its anchor on the screen on ${bubbleFrames - anchorOff}; her cushion offered '${LIBRARY_CHIPS.getUp}' on ${chipOffered} of 180 frames` +
        `${bubbleFrames === 0 ? ' — THE OWL NEVER READ THROUGH THE HOLD: this asserts nothing about her bubble' : ''}`,
    );
    say(fadedReading === 0, `  the owl whole through the hold: faded on ${fadedReading} of 180 frames (the fade is for her flight past the lens, never her reading)`);
    note(`STORY CAMERA ${label}: she covers ${(herShare * 100).toFixed(1)}% of the frame (the exhibit camera's own bound ${HER_SHARE_MAX * 100}%)`);
    // The breathing: watched on through the reading, then each fixed point's sway about its own middle.
    for (let t = 0; t < BREATH_WATCH && library.storyPhase === 'reading'; t += CHILD_DT) {
      frame();
      breathe();
    }
    const readingSway = swayOf(breath);
    say(
      breath.length * CHILD_DT >= BREATH_LEAST && readingSway >= BREATH_FLOOR_PX && readingSway <= BREATH_CEILING_PX && worstStep <= BREATH_STEP_PX,
      `  the camera breathes through the reading: over ${(breath.length * CHILD_DT).toFixed(1)} s the story chair swayed ${readingSway.toFixed(2)} px from its middle ` +
        `(${BREATH_FLOOR_PX}–${BREATH_CEILING_PX} wanted), and never more than ${worstStep.toFixed(3)} px in a frame across the whole shot (${BREATH_STEP_PX} allowed)` +
        `${breath.length * CHILD_DT < BREATH_LEAST ? ` — ONLY ${(breath.length * CHILD_DT).toFixed(1)} s OF READING TO MEASURE` : ''}`,
    );
    }
    // Home: up — the chip, a jump, the tap's road — or the story ends under her.
    let home = 0;
    let homeAfter = Number.NaN;
    let endedAt = Number.NaN;
    if (up === 'story ends') {
      let t = 0;
      while (library.storyPhase === 'reading' && t < 240) {
        frame();
        t += CHILD_DT;
      }
      endedAt = t;
    } else if (up === 'chip') {
      library.interactZones().find((zone) => zone.id === `library-sit:${seat}`)?.actions?.()[0]?.run();
    } else if (up === 'jump') {
      child.input.pressVirtual('jump');
    } else {
      library.standUp();
    }
    const limit = up === 'story ends' ? HOME_WITHIN_END : HOME_WITHIN_CANCEL;
    while (home < limit + 2) {
      frame();
      home += CHILD_DT;
      if (Number.isNaN(homeAfter) && !story.active && camera.poseDistance === 0) homeAfter = home;
    }
    const orbit = Math.hypot(camera.focusPoint.x - player.position.x, camera.focusPoint.z - player.position.z);
    say(
      homeAfter <= limit && Math.abs(camera.targetZoom - zoomBefore) < 1e-9 && orbit <= 0.3,
      `  home: ${up === 'story ends' ? `the story ended ${endedAt.toFixed(1)} s on with her still sitting, and` : `she got up by ${up === 'standUp' ? "Library.standUp (a tap's own road)" : `the ${up}`}, and`} ` +
        `the camera was on the rig again ${Number.isNaN(homeAfter) ? 'NEVER' : `${homeAfter.toFixed(2)} s`} after (${limit.toFixed(2)} allowed; pose ${camera.poseDistance.toFixed(4)} m off it), ` +
        `at zoom ${camera.targetZoom.toFixed(3)} (she had ${zoomBefore.toFixed(3)}), orbiting her (${orbit.toFixed(2)} m across the floor, 0.3 allowed)`,
    );
    if (library.playerIsSeated) library.standUp();
    child.run(0.3);
    // Nothing trapped: the stick walks her, away from the rug, and the camera follows her there as it
    // always does — a camera left orbiting where the shot ended reads as home only while she stands still.
    const from = child.room();
    child.run(1, child.towards(0, 1));
    const walked = Math.hypot(child.room().x - from.x, child.room().z - from.z);
    child.run(1);
    const follows = Math.hypot(camera.focusPoint.x - player.position.x, camera.focusPoint.z - player.position.z);
    // Held up: by what, swept along the way she faces (everyone is solid).
    let inTheWay = '';
    if (walked < 1) {
      const herBody = (player as unknown as { body: CharacterBody }).body.collider;
      const ahead = { x: Math.sin(player.facing), y: 0, z: Math.cos(player.facing) };
      const hit = world.physics.world.castShape(herBody.translation(), herBody.rotation(), ahead, herBody.shape, 0, 1, false, world.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, herBody);
      inTheWay = hit ? ` — in her way: ${world.physics.infoOf(hit.collider)?.what ?? '(unnamed)'}, ${hit.time_of_impact.toFixed(2)} m ahead` : ' — nothing in her way within 1 m ahead';
    }
    say(
      walked >= 1 && !player.riding && follows <= 0.3,
      `  and the stick walks her afterwards: ${walked.toFixed(2)} m in a second (at least 1), riding ${player.riding}${inTheWay}; a second after she stops, the camera orbits her ` +
        `${follows.toFixed(2)} m across the floor from her (0.3 allowed: it followed her)`,
    );
  }
  camera.resize(SCREEN.width, SCREEN.height);
  if (hat) {
    player.model.hatAnchor.remove(hat.root);
    player.model.setHatWorn(false);
    player.wornHat = null;
  }
  // Back at the desk's front, as the clauses before this one leave her.
  if (!quietly(() => library.requestEnterDoor())) throw new Error('STORY CAMERA: /library-door refused her');
  child.run(0.3);
  child.enter({ x: LIBRARY_DESK_STAND.x, z: LIBRARY_DESK_STAND.z, facing: LIBRARY_DESK_STAND.facing });
  child.run(0.5);
}

// ── Track C (#719: the den's walls, the secret shelf, the dragon and the cat, plan Steps 11-13) adds its clauses below this line. ──

/**
 * **How deep room-local `p` is inside a registered solid**, metres (negative:
 * outside) — a disc by its radius, a capsule by its half-thickness about its
 * segment, a box by the least inward distance to its four edges, whichever way
 * they are wound. For the SWEEP clause, which asks it of every solid the
 * swinging leaf passes over.
 */
function depthInSolid(solid: LibraryFootprint, p: LocalPoint): number {
  if (solid.shape === 'disc') return solid.radius - Math.hypot(p.x - solid.points[0]!.x, p.z - solid.points[0]!.z);
  if (solid.shape === 'wall') return solid.radius - segmentDistance(solid.points[0]!, solid.points[1]!, p);
  const corners = solid.points;
  let area = 0;
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    area += a.x * b.z - b.x * a.z;
  }
  const orientation = Math.sign(area) || 1;
  let depth = Infinity;
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const cross = (ex * (p.z - a.z) - ez * (p.x - a.x)) / Math.hypot(ex, ez);
    depth = Math.min(depth, cross * orientation);
  }
  return depth;
}

/** How far a point of the swinging leaf may reach into another solid's footprint and still be a graze, not a sweep: a centimetre, under the leaf's own ink. */
const SWEEP_GRAZE = 0.01;
/** The plan's accepted clip north of the doorway's edge by the leaf's front-free corner (4.5 cm at about 8.5°, plan Step 12), as the most it may be. */
const JAMB_CLIP_ACCEPTED = 0.05;
/** A point-sized probe for "is this exact spot bare floor" — where a body of her size would be in a wall either way. */
const POINT_PROBE = 0.05;

/**
 * **SECRET SHELF** (#719, plan Step 12) — the real child, at the pull stand,
 * presses **Pull the book!** and the leaf swings open into the den.
 *
 * Measured on every frame of the swing: the angle never falls back, never
 * steps further than the ease-out cubic's steepest rate, lands at exactly
 * `SWING_END` 1.8–2.0 s after the press (the slide, then the swing), and the
 * shut case's middle is solid on every turning frame — the swap is on landing.
 * Open: the fill from the arrival reaches every keep-out, the den's included,
 * with zero pockets; the case's old middle is clear and the open leaf's is not;
 * a fill seeded beside the dragon reaches the arrival and the way out
 * (enterable *and* leavable); the open leaf is marched at from sixteen bearings
 * and landed on across its footprint; the walls still hold, in room ∪ den; a
 * walker passes under the lintel; and the pull zone offers nothing. SWEEP:
 * the leaf's rectangle, sampled through every angle, passes over no other
 * solid and no keep-out outside the den, and its front-free corner clips the
 * north jamb's drawn edge by no more than the plan accepts. FADE: in the den
 * the west wall and the leaf go translucent; in the central aisle nothing does.
 *
 * `seal-den` walls the doorway up once the leaf has landed (the open fills go
 * red); `open-leaf-hollow` takes the open collider out once it has landed (the
 * open leaf's middle is reachable). `LIBRARY_CHECK_REMOVE='the secret shelf'`
 * is REACHABILITY's red above: the den reachable while shut.
 */
console.log('\nSECRET SHELF — the real child pulls the gold book; the leaf swings open into the den, the shut collider holding to the last frame:');
{
  const leaf = library.secretShelf;
  const spec = LIBRARY_SECRET_BOOKCASE;
  const size = libraryBookcaseSize(spec.kind);
  const [gapNorth, gapSouth] = libraryDenGap();
  const shut = leaf.shutFootprint;
  const open = leaf.openFootprint;
  const player = child.player;
  const middleClear = (box: BoxFootprint): boolean => roomFor(physics, OX + box.x, OZ + box.z, LIBRARY_FLOOR_Y);
  /**
   * Is a footprint's middle bare floor, asked with a point-sized probe: the
   * open footprint lies 0.3 m off the den's south wall, so a body of her size
   * at its middle is in that wall whether or not the leaf is there, and only a
   * point can say which.
   */
  const middleBare = (box: BoxFootprint): boolean => roomFor(physics, OX + box.x, OZ + box.z, LIBRARY_FLOOR_Y, POINT_PROBE);
  const zones = (): InteractZone[] => library.interactZones();
  const pullZone = (): InteractZone | undefined => zones().find((zone) => zone.id === LIBRARY_SECRET_BOOK_ZONE);
  const pullChip = (): ZoneAction | undefined => pullZone()?.actions?.().find((action) => action.id === PRIMARY_ACTION);
  const denSpots = libraryKeepOuts().filter((spot) => spot.den);

  // Shut to begin with: SIT left her standing in the room, and nothing has pulled the book.
  say(!leaf.open && !leaf.swinging && leaf.angle === 0 && !library.denOpen && !library.denRoot.visible, `shut to begin with: angle ${leaf.angle}, open ${leaf.open}, the den hidden (${library.denRoot.visible})`);
  say(
    !middleClear(shut) && !middleBare(shut) && middleBare(open),
    `shut, the case's middle (${shut.x.toFixed(2)}, ${shut.z.toFixed(2)}) is solid and the open footprint's middle (${open.x.toFixed(2)}, ${open.z.toFixed(2)}) is bare den floor (a ${POINT_PROBE} m probe is clear there)`,
  );
  // The open footprint, read back against the layout: along the den's south
  // wall's inner face, the leaf's own length and depth, facing into the den.
  say(
    Math.abs(open.x - (spec.at.x - size.length / 2)) < 1e-9 &&
      Math.abs(open.z + open.halfDepth - LIBRARY_DEN_INNER.south) < 1e-9 &&
      Math.abs(open.z - (gapSouth - size.depth / 2)) < 1e-9 &&
      open.facing === 180 &&
      Math.abs(open.halfLength - size.length / 2) < 1e-9 &&
      Math.abs(open.halfDepth - size.depth / 2) < 1e-9,
    `the open footprint lies flush along the den's south wall (its back on z ${(open.z + open.halfDepth).toFixed(2)}, the wall's inner face ${LIBRARY_DEN_INNER.south.toFixed(2)}), ` +
      `x ${(open.x - open.halfLength).toFixed(2)}..${(open.x + open.halfLength).toFixed(2)}, facing ${open.facing} (into the den), the case's own ${size.length.toFixed(2)} x ${size.depth.toFixed(2)}`,
  );

  // At the pull stand; the twinkle, over one period shut.
  child.stand(LIBRARY_SECRET_STAND.x, LIBRARY_SECRET_STAND.z, LIBRARY_SECRET_STAND.facing);
  camera.snapTo(player.position);
  let peak = 0;
  let trough = 1;
  for (let i = 0; i < Math.round(TWINKLE_PERIOD / CHILD_DT) + 2; i += 1) {
    child.step();
    const opacity = (leaf.twinkle.material as SpriteMaterial).opacity;
    peak = Math.max(peak, opacity);
    trough = Math.min(trough, opacity);
  }
  say(peak > 0.9 && trough === 0, `shut, the gold book twinkles: over ${TWINKLE_PERIOD} s its sprite's opacity peaks at ${peak.toFixed(2)} and rests at ${trough.toFixed(2)}`);

  // The chip: on the gold book where it stands shut, stood at the pull stand, the rainbow round the book itself.
  library.roomRoot.updateMatrixWorld(true);
  const bookWorld = leaf.pullBook.getWorldPosition(new Vector3());
  const zone = pullZone();
  const chip = pullChip();
  const reach = zone ? Math.hypot(player.position.x - zone.standX, player.position.z - zone.standZ) : Infinity;
  const zoneOffBook = zone ? Math.hypot(zone.x - bookWorld.x, zone.z - bookWorld.z) : Infinity;
  const standOff = zone ? Math.hypot(zone.standX - (OX + LIBRARY_SECRET_STAND.x), zone.standZ - (OZ + LIBRARY_SECRET_STAND.z)) : Infinity;
  say(
    !!zone && chip?.label === LIBRARY_CHIPS.pull && reach <= standRadiusOf(zone) && zoneOffBook < 1e-6 && standOff < 1e-9 && zone.highlight?.object === leaf.pullBook && zone.verb === 'Pull',
    `standing at ${LIBRARY_SECRET_STAND.what} (${LIBRARY_SECRET_STAND.x.toFixed(2)}, ${LIBRARY_SECRET_STAND.z.toFixed(2)}), '${LIBRARY_SECRET_BOOK_ZONE}' offers '${chip?.label ?? 'nothing'}' ` +
      `(wanted '${LIBRARY_CHIPS.pull}'), ${reach.toFixed(2)} m from its stand (reach ${zone ? standRadiusOf(zone) : '?'}), the zone ${zoneOffBook.toFixed(3)} m off the book, ` +
      `its stand ${standOff.toFixed(3)} m off the layout's, verb '${zone?.verb ?? '?'}', the rainbow ${zone?.highlight?.object === leaf.pullBook ? 'rings' : 'does NOT ring'} the gold book`,
  );
  // The gold book itself: inside its case's drawn box (drawn implies solid), on its shelf, in gold.
  const bookLocal = { x: bookWorld.x - OX, z: bookWorld.z - OZ };
  const shelfTop = size.shelfTops[LIBRARY_SECRET_BOOK.shelf] ?? Number.NaN;
  const bookBase = bookWorld.y - LIBRARY_FLOOR_Y; // flat-ok: height over the reading room's own flat floor, off the sphere
  const cover = leaf.pullBook.getObjectByName('secretBook-cover');
  const gold = cover instanceof Mesh && (cover.material as MeshToonMaterial).color.equals(new Color(ART.helmetGold));
  say(
    outsideBox(shut, bookLocal.x, bookLocal.z) < 0 && Math.abs(bookBase - shelfTop) <= 0.02 && gold && leaf.pullBook.name === 'library.secretBook',
    `the gold book '${leaf.pullBook.name}' stands ${(-outsideBox(shut, bookLocal.x, bookLocal.z)).toFixed(3)} m inside the shut case's drawn box at (${bookLocal.x.toFixed(2)}, ${bookLocal.z.toFixed(2)}), ` +
      `its base at ${bookBase.toFixed(3)} m on shelf ${LIBRARY_SECRET_BOOK.shelf} (${shelfTop.toFixed(3)}), painted ${gold ? 'helmetGold' : 'NOT gold'}`,
  );

  // The gold book stands alone in its gap: no book of the row it stands in
  // passes through it. The furnisher leaves the gap (`shelveFace`'s
  // `pullBookGap`); nothing else would notice it gone — the row's books and the
  // gold one are drawn by different owners, and both draw happily through each
  // other. Measured in the leaf's own frame, off the drawn geometry: every row
  // book whose height range meets the gold book's is on its shelf. And the
  // whole drawn book stands inside the leaf's own box — the box both of its
  // colliders are — so drawn is solid, shut and open.
  {
    leaf.leaf.updateMatrixWorld(true);
    const toLeaf = new Matrix4().copy(leaf.leaf.matrixWorld).invert();
    /** An ink outline — an inverted hull, drawn back-faced — is a line round a shape, not the shape. */
    /** The leaf-frame box round an object's drawn bodies, its ink outlines left out. */
    const boxInLeaf = (object: Object3D): Box3 => {
      const box = new Box3();
      object.traverse((part) => {
        if (!(part instanceof Mesh) || part instanceof InstancedMesh || isOutlineMesh(part)) return;
        part.geometry.computeBoundingBox();
        box.union(part.geometry.boundingBox!.clone().applyMatrix4(new Matrix4().multiplyMatrices(toLeaf, part.matrixWorld)));
      });
      return box;
    };
    const goldBox = boxInLeaf(leaf.pullBook);
    const row = leaf.leaf.getObjectByName('library.secretShelf.books');
    const sameShelf: Box3[] = [];
    if (row instanceof InstancedMesh) {
      row.geometry.computeBoundingBox();
      const instance = new Matrix4();
      for (let i = 0; i < row.count; i += 1) {
        row.getMatrixAt(i, instance);
        const book = row.geometry.boundingBox!.clone().applyMatrix4(new Matrix4().multiplyMatrices(new Matrix4().multiplyMatrices(toLeaf, row.matrixWorld), instance));
        if (book.max.y > goldBox.min.y + 1e-6 && book.min.y < goldBox.max.y - 1e-6) sameShelf.push(book); // flat-ok: heights in the secret leaf's own frame, object-local
      }
    }
    /** How far apart along the row (leaf +X) a book and the gold book stand: negative where they pass through each other. */
    const apart = (book: Box3): number => Math.max(book.min.x - goldBox.max.x, goldBox.min.x - book.max.x);
    const through = sameShelf.filter((book) => book.intersectsBox(goldBox) && apart(book) < -1e-4);
    const nearest = sameShelf.reduce((least, book) => Math.min(least, apart(book)), Infinity);
    say(
      !goldBox.isEmpty() && sameShelf.length >= 10 && through.length === 0 && nearest >= 0,
      `the gold book stands alone in its gap: ${sameShelf.length} book(s) of its row on shelf ${LIBRARY_SECRET_BOOK.shelf} (at least 10 wanted), ` +
        `${through.length} pass(es) through it (x ${goldBox.min.x.toFixed(3)}..${goldBox.max.x.toFixed(3)} in the leaf's frame); the nearest stands ${nearest.toFixed(3)} m beside it`,
    );
    // Inside the leaf's own box: x along its length, y up its height, z
    // through its depth to the front its colliders stop at.
    // flat-ok: heights in the secret leaf's own frame, object-local
    const inside = Math.min(goldBox.min.x, size.length - goldBox.max.x, goldBox.min.y, size.height - goldBox.max.y, goldBox.min.z, size.depth - goldBox.max.z);
    say(
      !goldBox.isEmpty() && inside >= 0,
      `the whole drawn gold book stands inside the leaf's own ${size.length.toFixed(2)} x ${size.height.toFixed(2)} x ${size.depth.toFixed(2)} box, the box its shut and open colliders are: ` +
        // flat-ok: heights in the secret leaf's own frame, object-local
        `y ${goldBox.min.y.toFixed(3)}..${goldBox.max.y.toFixed(3)}, z ${goldBox.min.z.toFixed(3)}..${goldBox.max.z.toFixed(3)} (its front ${(size.depth - goldBox.max.z).toFixed(3)} m inside the case's), ` +
        `${inside.toFixed(3)} m clear of the box at its nearest`,
    );
  }

  // Press. The swing, frame by frame.
  const homeZ = leaf.pullBook.position.z;
  const pressedAt = child.frames;
  chip?.run();
  let lastAngle = leaf.angle;
  let monotone = true;
  let maxStep = 0;
  let landedFrame = -1;
  let turningFrames = 0;
  let heldThrough = true;
  /** The swing's angle when the doorway first had room for her: the leaf's solid swings with it (#891). */
  let doorwayOpenedAt: number | null = null;
  let slidOut = 0;
  for (let i = 0; i < 150; i += 1) {
    child.step();
    const angle = leaf.angle;
    if (angle < lastAngle - 1e-9) monotone = false;
    maxStep = Math.max(maxStep, angle - lastAngle);
    slidOut = Math.max(slidOut, leaf.pullBook.position.z - homeZ);
    if (angle > 0 && !leaf.open) {
      turningFrames += 1;
      // The leaf's drawn middle, wherever the swing has it this frame.
      leaf.leaf.updateMatrixWorld(true);
      const middle = leaf.leaf.localToWorld(new Vector3(size.length / 2, size.height / 2, size.depth / 2));
      if (bareAt(physics, middle.x, middle.y, middle.z, POINT_PROBE)) heldThrough = false;
      if (middleClear(shut)) doorwayOpenedAt ??= angle;
    }
    if (landedFrame < 0 && leaf.open) landedFrame = child.frames - pressedAt;
    lastAngle = angle;
  }
  const steepest = (SWING_END * 3) / SWING_SECONDS;
  const landedAfter = landedFrame * CHILD_DT;
  say(
    leaf.swinging === false && leaf.open && monotone && maxStep <= steepest * CHILD_DT + 1e-6,
    `the swing is monotone (never falls back) and never steps more than its steepest rate: the largest frame step ${maxStep.toFixed(4)} rad ` +
      `(the ease-out cubic's ${(steepest * CHILD_DT).toFixed(4)} at most)`,
  );
  say(
    Math.abs(leaf.angle - SWING_END) <= 1e-6 && landedFrame > 0 && landedAfter >= 1.8 && landedAfter <= 2.0,
    `it lands at ${leaf.angle.toFixed(6)} rad (π/2 wanted) ${landedAfter.toFixed(3)} s after the press (1.8–2.0: the slide's ${SLIDE_SECONDS} s then the swing's ${SWING_SECONDS} s)`,
  );
  say(
    turningFrames >= 60 && heldThrough,
    `during the swing (${turningFrames} turning frames) the leaf's drawn middle was solid on every frame: she can never walk through a half-open leaf — its solid swings with it ` +
      `(#891: one moving solid, posed by the drawing; the old engine held the shut case's whole footprint until the landing frame)`,
  );
  note(`the swing: the doorway (the shut case's middle) first had room for her at ${doorwayOpenedAt === null ? 'no angle — only once landed' : `${doorwayOpenedAt.toFixed(3)} rad of ${SWING_END.toFixed(3)}`}`);
  say(
    slidOut >= SLIDE - 0.005 && Math.abs(leaf.pullBook.position.z - homeZ) < 1e-3,
    `the gold book slid ${slidOut.toFixed(3)} m out of its row (${SLIDE} wanted) and has eased home (${(leaf.pullBook.position.z - homeZ).toFixed(4)} m out now)`,
  );

  // The mutations: once the leaf has landed, wall the doorway up, or take the open collider out.
  const sealing = mutating('seal-den') ? blockSegment(OX - LIBRARY_HALF_X, OZ + gapNorth, OX - LIBRARY_HALF_X, OZ + gapSouth, LIBRARY_WALL_HALF, 'seal-den') : null;
  if (sealing) note(`WALLED the den's doorway up (x ${-LIBRARY_HALF_X}, z ${gapNorth}..${gapSouth}, half ${LIBRARY_WALL_HALF}) once the leaf landed, on purpose — this run must go red`);
  // The leaf is one moving solid (#891), open or shut: hollow, it is out of the world.
  const hollow = mutating('open-leaf-hollow') ? leaf.solid : undefined;
  if (hollow) {
    physics.setMoverEnabled(hollow, false);
    physics.stepWorld();
    note(`TOOK the leaf's moving solid ('the secret shelf') out once it landed open, on purpose — this run must go red`);
  }

  // OPEN: the doorway is clear, the open leaf solid, the den enterable and leavable.
  say(middleClear(shut) && !middleBare(open), `open: the case's old middle is clear floor for a body of her size and the open leaf's middle is solid to a ${POINT_PROBE} m probe`);
  const pullOffer = pullZone()?.actions?.().length ?? -1;
  say(pullOffer === 0, `open, the pull zone offers ${pullOffer} action(s): unselectable, so Selection's cached box for a book that has swung away is never consulted`);
  say(library.denOpen && library.denRoot.visible, `the Library says the den is open (${library.denOpen}) and draws it (${library.denRoot.visible})`);
  const seen = fill(physics, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z);
  const keepOuts = libraryKeepOuts();
  const unreached = keepOuts.filter((spot) => !reachedAt(seen, OX + spot.x, OZ + spot.z));
  for (const spot of unreached.slice(0, 4)) say(false, `${spot.what} at (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}) is not reachable from the arrival with the leaf open`);
  say(
    unreached.length === 0 && denSpots.length > 0,
    `from the arrival the fill reaches every keep-out, the den's ${denSpots.length} included: ${keepOuts.length - unreached.length} of ${keepOuts.length}`,
  );
  const pockets = [...seen.clear].filter((k) => !seen.reached.has(k));
  // As with the shut den above: a cell the walking fill cannot reach is a pocket only if she cannot leave it.
  const stuck = pockets.filter((k) => leavesBy(physics, OX + cellCentre(k).x, OZ + cellCentre(k).z) === null);
  say(stuck.length === 0, `zero pockets with the leaf open: ${stuck.length} clear cell(s) she cannot leave of ${seen.clear.size} (${pockets.length} unreached by walking)${stuck.length > 0 ? `, e.g. (${cellCentre(stuck[0]!).x.toFixed(2)}, ${cellCentre(stuck[0]!).z.toFixed(2)})` : ''}`);
  say(
    reachedAt(seen, OX + shut.x, OZ + shut.z) && !reachedAt(seen, OX + open.x, OZ + open.z),
    `the fill reaches the case's old middle (${shut.x.toFixed(2)}, ${shut.z.toFixed(2)}) and not the open leaf's (${open.x.toFixed(2)}, ${open.z.toFixed(2)})`,
  );
  const fromDen = fill(physics, OX + LIBRARY_DRAGON_STAND.x, OZ + LIBRARY_DRAGON_STAND.z);
  say(
    reachedAt(fromDen, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z) && reachedAt(fromDen, OX + LIBRARY_DOOR_X, OZ + LIBRARY_HALF_Z),
    `a fill seeded ${LIBRARY_DRAGON_STAND.what} reaches the arrival and the way out's centre: the den is enterable and leavable (${fromDen.reached.size} cells)`,
  );

  // MARCHED at the open leaf, 16 bearings, both strides: her edge never gets into its drawn footprint past the corner allowance.
  {
    let marches = 0;
    let skipped = 0;
    let deepest = 0;
    const reachOut = Math.hypot(open.halfLength, open.halfDepth) + 2.2;
    for (let b = 0; b < 16; b += 1) {
      const angle = (b / 16) * Math.PI * 2;
      const start = new Vector3(OX + open.x + Math.cos(angle) * reachOut, 0, OZ + open.z + Math.sin(angle) * reachOut);
      if (!onFloor(start.x - OX, start.z - OZ) || !roomFor(physics, start.x, start.z, LIBRARY_FLOOR_Y)) {
        skipped += 1;
        continue;
      }
      for (const step of [0.05, PLAYER_LONGEST_STEP]) {
        marches += 1;
        const end = march(physics, start, new Vector3(OX + open.x, 0, OZ + open.z), step, reachOut + 1);
        deepest = Math.max(deepest, PLAYER_RADIUS - outsideBox(open, end.x - OX, end.z - OZ));
      }
    }
    say(
      marches >= 8 && deepest <= CORNER_ALLOWANCE,
      `${marches} marches at the open leaf from 16 bearings at 5 cm and the sprint stride (${skipped} starts skipped: off the floor or inside a solid): ` +
        `deepest a body's edge got into its drawn footprint ${deepest.toFixed(3)} m, allowance ${CORNER_ALLOWANCE.toFixed(3)}`,
    );
  }

  // LANDING on the open leaf: her feet find its top across its footprint; a
  // ring outside finds the floor — or another top where another standable
  // stands (west-3's, the case south of the doorway, at the leaf's hinge end),
  // as LANDING's own control leaves those to the higher one.
  {
    const present = library.standables;
    const standable = present.find((s) => s.what === SECRET_LEAF_OPEN);
    const shutStill = present.some((s) => s.what === `bookcase ${spec.id}`);
    if (!standable) {
      say(false, `the open leaf's top ('${SECRET_LEAF_OPEN}') is not in the world's tops now it has landed — nothing landed on`);
    } else {
      let points = 0;
      let missed = 0;
      let controls = 0;
      let controlWrong = 0;
      let covered = 0;
      for (const [u, v] of grid(standable.footprint, 0)) {
        points += 1;
        const y = topUnder(OX + u, OZ + v, standable.top + 0.1);
        if (Math.abs(y - standable.top) > FEET_TOLERANCE) missed += 1;
      }
      for (const [u, v] of grid(standable.footprint, 0.1)) {
        if (present.some((other) => other !== standable && footprintCovers(other.footprint, u, v))) {
          covered += 1;
          continue;
        }
        // The lintel over the doorway (3.20 m, a solid of its own that nobody stands on) or the leaf's own lamp is met first by a foot put down in its span.
        const metFirst = physics.groundBelow(OX + u, LIBRARY_FLOOR_Y + standable.top + 0.1, OZ + v, standable.top + 2);
        if (metFirst && ['library lintel', "the secret shelf's lamp"].includes(physics.infoOf(metFirst.collider)?.what ?? '')) {
          covered += 1;
          continue;
        }
        controls += 1;
        const y = topUnder(OX + u, OZ + v, standable.top + 0.1);
        if (Math.abs(y) > FEET_TOLERANCE) controlWrong += 1;
      }
      say(
        !shutStill && points > 100 && missed === 0 && controls > 30 && controlWrong === 0,
        `her feet find the open leaf's top (${standable.top.toFixed(2)} m) at ${points - missed} of ${points} landings across its footprint, and the floor at ${controls - controlWrong} of ${controls} ` +
          `points 0.1 m outside it (${covered} under another top or the lintel, left to it); the shut case's top is ${shutStill ? 'STILL' : 'no longer'} somewhere to land`,
      );
    }
  }

  // The walls hold with the leaf open: the same 48 marches end in the room or the den, or through the door.
  {
    let escaped = 0;
    let intoDen = 0;
    for (let i = 0; i < 12; i += 1) {
      const t = -0.9 + (1.8 * i) / 11;
      for (const [from, to] of [
        [new Vector3(OX + t * LIBRARY_INNER_X, 0, OZ - 6), new Vector3(OX + t * LIBRARY_INNER_X, 0, OZ - 30)],
        [new Vector3(OX + t * LIBRARY_INNER_X, 0, OZ + 9), new Vector3(OX + t * LIBRARY_INNER_X, 0, OZ + 30)],
        [new Vector3(OX - 12, 0, OZ + t * LIBRARY_INNER_Z), new Vector3(OX - 40, 0, OZ + t * LIBRARY_INNER_Z)],
        [new Vector3(OX + 12, 0, OZ + t * LIBRARY_INNER_Z), new Vector3(OX + 40, 0, OZ + t * LIBRARY_INNER_Z)],
      ] as const) {
        const end = march(physics, from, to, PLAYER_LONGEST_STEP, 30);
        const lx = end.x - OX;
        const lz = end.z - OZ;
        const inRoom = Math.abs(lx) <= LIBRARY_HALF_X + 0.05 && Math.abs(lz) <= LIBRARY_HALF_Z + 0.05;
        const inDen = libraryDenContains(lx, lz);
        const throughDoor = Math.abs(lx - LIBRARY_DOOR_X) < LIBRARY_DOOR_HALF && lz > LIBRARY_INNER_Z;
        if (inDen) intoDen += 1;
        if (!inRoom && !inDen && !throughDoor && !libraryOlderContains(lx, lz)) escaped += 1;
      }
    }
    // The control that the instrument can see an open door: the doorway is 4 m wide (LIBRARY_DEN_DOOR_HALF 2) and the 12 stripes above are 2.08 m apart, one of them at the leaf,
    // so whether one runs through it is a matter of where the stripes fall. Aimed at the doorway's middle, from the room, a march MUST end in the den.
    // Nobody else is standing in the doorway's way: the girl who tried the secret shelf stood in front of it
    // (the den's stand, room (-16.97, -4.34)), a body of the world the marching body cannot pass — a march at the doorway
    // slid round her or stuck on the leaf's end by the luck of what else was in the world (9 Dec: 3 of 3; with the ceilings in, 2 of 3).
    child.stand(LIBRARY_DESK_STAND.x, LIBRARY_DESK_STAND.z, LIBRARY_DESK_STAND.facing);
    child.run(0.5);
    let doorMarches = 0;
    let doorEnded = 0;
    const doorEnds: string[] = [];
    for (const dz of [-0.2, 0, 0.2]) {
      doorMarches += 1;
      const end = march(physics, new Vector3(OX - 12, 0, OZ + LIBRARY_SECRET_BOOKCASE.at.z + dz), new Vector3(OX - 40, 0, OZ + LIBRARY_SECRET_BOOKCASE.at.z + dz), PLAYER_LONGEST_STEP, 30);
      doorEnds.push(`dz ${dz}: (${(end.x - OX).toFixed(2)}, ${(end.z - OZ).toFixed(2)})`);
      if (libraryDenContains(end.x - OX, end.z - OZ)) doorEnded += 1;
    }
    say(
      escaped === 0 && doorEnded === doorMarches && doorMarches > 0,
      `the walls hold with the leaf open: ${escaped} of 48 marches left the room and the den other than through the door (${intoDen} of the stripes ended in the den); CONTROL: ${doorEnded} of ${doorMarches} marches aimed at the doorway's middle ended in the den (${doorEnds.join('; ')})`,
    );
  }

  // Under the lintel, open: a walker passes into the den, a flier over the case's height still stops.
  {
    const caseTop = size.height;
    const throughZ = OZ + spec.at.z;
    const atLintel = -LIBRARY_INNER_X + PLAYER_RADIUS - RESOLVER_SLACK;
    const outside = -(LIBRARY_HALF_X + LIBRARY_WALL_HALF) - PLAYER_RADIUS;
    const walker = marchAt(new Vector3(OX - 16, LIBRARY_FLOOR_Y, throughZ), -1, 0, 0.05).x - OX;
    const flier = marchAt(new Vector3(OX - 16, LIBRARY_FLOOR_Y + caseTop + 0.8, throughZ), -1, 0, 0.05).x - OX;
    say(
      libraryDenContains(walker, spec.at.z) && walker < outside && flier >= atLintel,
      `with the leaf open a walker on the floor passes under the lintel into the den (to x ${walker.toFixed(2)}) and a flier at ${(caseTop + 0.8).toFixed(2)} m still stops at it (x ${flier.toFixed(2)}, at least ${atLintel.toFixed(2)})`,
    );
  }

  // The mutations' traces come out, so what follows measures the game.
  if (sealing) unblock(sealing);
  if (hollow) {
    physics.setMoverEnabled(hollow, true);
    physics.stepWorld();
  }

  // SWEEP: the leaf's rectangle, sampled through every angle of its swing, in the room's frame.
  {
    const hinge = { x: spec.at.x, z: gapSouth };
    const yaw = (spec.facing * Math.PI) / 180;
    const L = size.length;
    const D = size.depth;
    /** Leaf-local (u along its length, v through its depth) at swing angle `a`, room-local. */
    const leafPoint = (a: number, u: number, v: number): LocalPoint => {
      const hx = u * Math.cos(a) + v * Math.sin(a);
      const hz = -u * Math.sin(a) + v * Math.cos(a);
      return { x: hinge.x + hx * Math.cos(yaw) + hz * Math.sin(yaw), z: hinge.z - hx * Math.sin(yaw) + hz * Math.cos(yaw) };
    };
    // CONTROL on the sweep's own geometry: shut, the leaf's middle is the shut footprint's; open, the open one's.
    const shutMiddle = leafPoint(0, L / 2, D / 2);
    const openMiddle = leafPoint(SWING_END, L / 2, D / 2);
    say(
      Math.hypot(shutMiddle.x - shut.x, shutMiddle.z - shut.z) < 1e-9 && Math.hypot(openMiddle.x - open.x, openMiddle.z - open.z) < 1e-9,
      `CONTROL: the sweep's leaf at 0 is the shut footprint (middle ${shutMiddle.x.toFixed(2)}, ${shutMiddle.z.toFixed(2)}) and at π/2 the open one (${openMiddle.x.toFixed(2)}, ${openMiddle.z.toFixed(2)})`,
    );
    // Every other solid's plan footprint (`LibraryProps.footprints`, the plan each was held clear by), the leaf's own two left out.
    const others = library.footprints.filter((solid) => solid.what !== SECRET_LEAF_OPEN && solid.what !== `bookcase ${LIBRARY_SECRET_BOOKCASE.id}`);
    const roomKeepOuts = libraryKeepOuts().filter((spot) => !spot.den);
    let deepestSolid = { what: 'none', depth: -Infinity, at: { x: 0, z: 0 }, angle: 0 };
    let deepestInClip = { what: 'none', depth: -Infinity, angle: 0 };
    let deepestKeepOut = { what: 'none', depth: -Infinity };
    let clip = { over: -Infinity, angle: 0 };
    let samples = 0;
    let inClip = 0;
    const steps = 180;
    for (let ai = 0; ai <= steps; ai += 1) {
      const a = (ai / steps) * SWING_END;
      for (let u = 0; u <= L + 1e-9; u += 0.05) {
        for (const v of [0, D / 2, D]) {
          const p = leafPoint(a, u, v);
          samples += 1;
          // North of the doorway's north edge is the accepted clip: the
          // front-free corner's swing past the shut case's own north end, into
          // the jamb's drawn edge and the drawn end of the case beside it
          // (west-1). It is measured by itself below, and bounded; here it is
          // set apart so that bound, not this clause, is what accepts it.
          const over = gapNorth - p.z;
          if (over > 0) {
            inClip += 1;
            if (over > clip.over) clip = { over, angle: a };
            for (const solid of others) {
              const depth = depthInSolid(solid, p);
              if (depth > deepestInClip.depth) deepestInClip = { what: solid.what, depth, angle: a };
            }
            continue;
          }
          for (const solid of others) {
            const depth = depthInSolid(solid, p);
            if (depth > deepestSolid.depth) deepestSolid = { what: solid.what, depth, at: p, angle: a };
          }
          for (const spot of roomKeepOuts) {
            const depth = spot.radius - Math.hypot(p.x - spot.x, p.z - spot.z);
            if (depth > deepestKeepOut.depth) deepestKeepOut = { what: spot.what, depth };
          }
        }
      }
    }
    say(
      others.length > 50 && samples - inClip > 40000 && deepestSolid.depth <= SWEEP_GRAZE,
      `the swing sweeps no other solid: ${samples - inClip} leaf points through ${steps + 1} angles against ${others.length} solids, the deepest any gets into one ` +
        `${deepestSolid.depth.toFixed(3)} m (${deepestSolid.what}, at (${deepestSolid.at.x.toFixed(2)}, ${deepestSolid.at.z.toFixed(2)}), ${((deepestSolid.angle * 180) / Math.PI).toFixed(1)}°; a graze of ${SWEEP_GRAZE} allowed)`,
    );
    say(
      roomKeepOuts.length > 50 && deepestKeepOut.depth <= 0,
      `and no keep-out outside the den: the nearest the leaf comes to one is ${(-deepestKeepOut.depth).toFixed(3)} m short of ${deepestKeepOut.what} (${roomKeepOuts.length} room keep-outs)`,
    );
    say(
      clip.over > 0 && clip.over <= JAMB_CLIP_ACCEPTED,
      `the front-free corner swings ${Math.max(0, clip.over).toFixed(3)} m north of the doorway's edge at ${((clip.angle * 180) / Math.PI).toFixed(1)}° — through the jamb's drawn edge and ` +
        `${deepestInClip.depth.toFixed(3)} m into ${deepestInClip.what} at ${((deepestInClip.angle * 180) / Math.PI).toFixed(1)}° (${inClip} leaf points) — ` +
        `the plan's accepted clip, up to ${JAMB_CLIP_ACCEPTED}: a slit beside the shut case would give the secret away`,
    );
  }

  // FADE: in the den, the west wall (its spans and the lintel) and the open leaf are not drawn at all, only their feet are, and the reading light is lit; in the central aisle, nothing does.
  child.stand(LIBRARY_DEN_DOORWAY_STAND.x, LIBRARY_DEN_DOORWAY_STAND.z, LIBRARY_DEN_DOORWAY_STAND.facing);
  camera.snapTo(player.position);
  for (let i = 0; i < 60; i += 1) child.step();
  const drawn = (object: Object3D): boolean => {
    for (let at: Object3D | null = object; at && at !== library.roomRoot; at = at.parent) if (!at.visible) return false;
    return true;
  };
  const stumpsDrawn = (): number => {
    let count = 0;
    library.roomRoot.traverse((object) => {
      if (object.name === 'library.stump' && drawn(object)) count += 1;
    });
    return count;
  };
  const poolAt = (): string => library.lighting.lights.filter((light) => light instanceof PointLight && libraryDenContains(light.position.x, light.position.z)).length.toString();
  say(!drawn(library.westWall), `in the den (${LIBRARY_DEN_DOORWAY_STAND.what}), the west wall is not drawn within 60 frames (opacity ${library.westMaterial.opacity.toFixed(2)})`);
  say(poolAt() === '1', `and ${poolAt()} of the room's ${LIBRARY_LIGHT_BUDGET} pools of light shines in the den`);
  const behindLeaf = { x: open.x, z: open.z - open.halfDepth - PLAYER_RADIUS - 0.3 };
  child.stand(behindLeaf.x, behindLeaf.z, 0);
  camera.snapTo(player.position);
  for (let i = 0; i < 60; i += 1) child.step();
  say(!drawn(leaf.leaf) && stumpsDrawn() === 3, `standing in the den just north of the open leaf at (${behindLeaf.x.toFixed(2)}, ${behindLeaf.z.toFixed(2)}), the leaf is not drawn (${leaf.fader.alpha.toFixed(2)}), and ${stumpsDrawn()} feet are: the wall's two spans' and the leaf's`);
  child.stand(0.6, 1.2, 180);
  camera.snapTo(player.position);
  for (let i = 0; i < 90; i += 1) child.step();
  const fadedStacks = library.stacks.filter((stack) => stack.alpha < 0.999).map((stack) => stack.id);
  say(
    library.westMaterial.opacity === 1 && leaf.fader.alpha === 1 && fadedStacks.length === 0 && drawn(library.westWall) && drawn(leaf.leaf) && stumpsDrawn() === 0 && poolAt() === '0',
    `CONTROL: in the open central aisle the west wall (${library.westMaterial.opacity.toFixed(2)}) and the leaf (${leaf.fader.alpha.toFixed(2)}) are solid again and no stack fades (${fadedStacks.join(', ') || 'none'})`,
  );
  note(
    `SECRET SHELF: hinge at (${spec.at.x.toFixed(2)}, ${gapSouth.toFixed(2)}), the leaf ${size.length.toFixed(2)} x ${size.depth.toFixed(2)} x ${size.height.toFixed(2)}; ` +
      `shut footprint (${shut.x.toFixed(2)}, ${shut.z.toFixed(2)}) facing ${shut.facing}, open (${open.x.toFixed(2)}, ${open.z.toFixed(2)}) facing ${open.facing}; ` +
      `the gold book at (${bookLocal.x.toFixed(2)}, ${bookLocal.z.toFixed(2)}) shut; landed ${landedAfter.toFixed(3)} s after the press; ${child.frames} frames stepped so far`,
  );
}

/**
 * **GUARD** (plan Decision 24) — found in the den with the leaf shut (what a
 * jet pack over the west wall, or a hand-typed link, amounts to), the leaf is
 * open one frame later, silently; and `requestEnter` into the den opens it in
 * the same call. Proved red by hand: the guard's lines deleted from
 * `Library.updateSecretLeaf`.
 */
/** Where GUARD stands her in the den with the leaf shut — CREATURES asks whether that visit met the dragon too. */
const GUARD_DEN_SPOT: LocalPoint = { x: -21, z: -5 };

console.log('\nGUARD — found in the den with the leaf shut, it opens at once; a link into the den opens it in the same call:');
{
  const leaf = library.secretShelf;
  const shut = leaf.shutFootprint;
  const open = leaf.openFootprint;
  const middleClear = (box: BoxFootprint): boolean => roomFor(physics, OX + box.x, OZ + box.z, LIBRARY_FLOOR_Y);
  const middleBare = (box: BoxFootprint): boolean => roomFor(physics, OX + box.x, OZ + box.z, LIBRARY_FLOOR_Y, POINT_PROBE);
  child.enter();
  say(!leaf.open && leaf.angle === 0 && !library.denRoot.visible, `in at the arrival the leaf is shut (angle ${leaf.angle}) and the den hidden (drawn: ${library.denRoot.visible})`);
  const inDen = GUARD_DEN_SPOT;
  child.stand(inDen.x, inDen.z, 270);
  const before = leaf.open;
  child.step();
  say(
    !before && leaf.open && Math.abs(leaf.angle - SWING_END) < 1e-9 && library.denRoot.visible && middleClear(shut) && !middleBare(open),
    `stood in the den at (${inDen.x}, ${inDen.z}) with the leaf shut, one frame later it is open (angle ${leaf.angle.toFixed(4)}), the den drawn (${library.denRoot.visible}), ` +
      `the doorway clear (${middleClear(shut)}) and the open leaf solid (${!middleBare(open)})`,
  );
  child.enter();
  const shutBetween = !leaf.open && leaf.angle === 0;
  child.enter({ x: inDen.x, z: inDen.z, facing: 270 });
  const where = child.room();
  say(
    shutBetween && leaf.open && libraryDenContains(where.x, where.z) && library.denRoot.visible,
    `shut again at the arrival (${shutBetween}); /library?at=${inDen.x},${inDen.z} (requestEnter into the den) opens it in the same call, before any frame: open ${leaf.open}, she stands at (${where.x.toFixed(2)}, ${where.z.toFixed(2)})`,
  );
  child.enter({ x: LIBRARY_SECRET_STAND.x, z: LIBRARY_SECRET_STAND.z, facing: LIBRARY_SECRET_STAND.facing });
  say(!leaf.open && leaf.angle === 0 && !library.denRoot.visible, `a link to the pull stand shuts it again (angle ${leaf.angle}, den drawn ${library.denRoot.visible})`);
}

/**
 * **FRESH VISIT** — pulled open, then out through the door link and back in
 * from the park at a sprint through the front door: the leaf is shut, the den
 * hidden, and its spots unreached again — every visit from the park starts
 * with the trick there to find.
 */
console.log('\nFRESH VISIT — out through the door and back in from the park, the leaf is shut again and the den sealed:');
{
  const leaf = library.secretShelf;
  const player = child.player;
  const denSpots = libraryKeepOuts().filter((spot) => spot.den);
  library
    .interactZones()
    .find((zone) => zone.id === LIBRARY_SECRET_BOOK_ZONE)
    ?.actions?.()
    .find((action) => action.id === PRIMARY_ACTION)
    ?.run();
  child.run(2.2);
  say(leaf.open, `pulled open again from the pull stand before leaving (open ${leaf.open})`);
  say(library.requestEnterDoor(), '/library-door puts her outside');
  child.run(1.2);
  say(!library.playerIsInside && !leaf.open && leaf.angle === 0, `outside (inside ${library.playerIsInside}), the leaf shut behind her (angle ${leaf.angle})`);
  // A sprint in through the front door, on the stick, from the foot of the steps.
  const frame = library.frame;
  const start = frame.foot(0, library.plan.stepFrontZ + 2.5);
  player.teleportTo(start.x, onGround(start.x, start.z).y, start.z, frame.yaw + Math.PI);
  camera.snapTo(player.position);
  const inward = child.towards(-Math.sin(frame.yaw), -Math.cos(frame.yaw), true);
  // Her companions stay in the world: formed up behind her after the
  // teleport, they once stood touching her (1.13 m off her middle against
  // 1.15 m of bodies) and her body could not walk out of the touch — the
  // sprint ran at 1.2 m/s for the whole 4 s and never reached the steps, so
  // this clause took them out. #891: the line now forms up from the bodies'
  // own widths, and a body walks away from anything it touches.
  const ownBody = (player as unknown as { body: CharacterBody }).body.collider;
  const companions: Collider[] = [];
  world.physics.world.forEachCollider((c) => {
    if (c !== ownBody && c.isEnabled() && c.collisionGroups() === PEOPLE_GROUPS && `${world.physics.infoOf(c)?.what}`.startsWith('companion')) companions.push(c);
  });
  let sprintFrames = 0;
  for (let i = 0; i < Math.round(4 / CHILD_DT) && !library.playerIsInside; i += 1) {
    child.step(inward);
    sprintFrames += 1;
  }
  child.run(0.5);
  const at = child.room();
  say(
    library.playerIsInside && Math.hypot(at.x - LIBRARY_ARRIVAL.x, at.z - LIBRARY_ARRIVAL.z) < 0.01 && !leaf.open && leaf.angle === 0 && !library.denRoot.visible,
    `a sprint through the front door enters at the arrival (${at.x.toFixed(2)}, ${at.z.toFixed(2)}) with the leaf shut (angle ${leaf.angle}) and the den hidden (drawn: ${library.denRoot.visible}), in ${(sprintFrames * CHILD_DT).toFixed(2)} s from the foot of the steps — her ${companions.length} companion(s) in the world, formed up behind her`,
  );
  const sealed = fill(physics, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z);
  const leaked = denSpots.filter((spot) => reachedAt(sealed, OX + spot.x, OZ + spot.z)).length;
  say(denSpots.length > 0 && leaked === 0, `and the den is sealed again: ${denSpots.length - leaked} of ${denSpots.length} den spots unreached from the arrival`);
}

/**
 * **CREATURES** (#719, plan Step 13) — the baby dragon on its nest of books in
 * the secret den, and the library cat asleep on her pile by the desk.
 *
 * - **Solid in their own shapes** (PR #722: one body per solid, its real top —
 *   the plan's "nobody jumps onto a dragon" disc to the ceiling went with the
 *   ceiling flag). Four bodies, registered by name: the nest a disc a step
 *   high; the dragon, the pile and the cat boxes. Every drawn point of each —
 *   the model's own vertices, outlines included, never the collider's own
 *   description — lies inside its body now and on every sampled frame of its
 *   life (the dragon's head turning to her, its tail, its breath, its puffs;
 *   the cat's ears and head as she is petted). The dragon's and the cat's tops
 *   measure under `FOOT_HALF_WIDTH`: they hold nobody.
 * - **Unreached and marched**: the open-state fill reaches neither creature's
 *   middle nor the nest's nor the pile's; a body marched at each drawn plan
 *   from sixteen bearings, at 5 cm and the sprint stride — the nest and the
 *   pile from the floor, the dragon from up on the nest's top, the cat from up
 *   on the pile's — never gets into it past the corner allowance.
 * - **Nobody stands on a dragon or a cat** — the real child jumps at each from
 *   sixteen bearings, from beside it and from a sprint run-up: never standing
 *   on its top, never wedged, never left in the air, never inside it.
 *   `wide-creature-tops` makes both tops whole: the same jumps must then land
 *   her on them (the control that this can see a child on a creature).
 * - **DEX**: GUARD's walk into the den already met it, when GUARD's spot is
 *   inside the meeting radius; taken back out of the collection, the CONTROL
 *   — 60 frames at the arrival, the leaf shut — leaves it unmet and its zone
 *   unoffered, and one frame at the dragon's stand meets it: Dragon friend,
 *   "Oh, a visitor for me!", a puff, the leaf open. Say hi twice: two of its
 *   answers in order and still one discovery. A visit later, "Hello again,
 *   friend!".
 * - **PUFF**: the belly glows past 1.0 within 0.7 s of a puff and is back at
 *   rest within 3 s; warm sprites rise; an idle puff comes by itself inside
 *   20 s (the vacuity guard); the head turns to her side within its look
 *   radius, and straight ahead beyond it.
 * - **CAT**: Pet the cat! twitches her ears and lifts her face within half a
 *   second, she is happy at 1 s and asleep by 3 s, hearts rise, she purrs, and
 *   a second press inside the guard changes nothing.
 *
 * Reds: `LIBRARY_CHECK_REMOVE='dragon'` / `'cat'` (both bodies of one),
 * `'the baby dragon'` / `'the library cat'` (the creature alone, its seat
 * still there), `LIBRARY_CHECK_MUTATE=wide-creature-tops`; by hand,
 * `DRAGON_MEET_RADIUS = 0.5` (DEX) and `PET_SECONDS = 0` (CAT).
 */
console.log('\nCREATURES — the baby dragon on its nest and the cat on her pile: solid in their own shapes, nobody gets into them, met, puffing and petted:');
{
  const den = library.den;
  const cat = library.cat;
  const player = child.player;
  const nest = LIBRARY_DRAGON_NEST;
  const lines = LIBRARY_LINES;
  /** How far outside its body a drawn point may stand: the posed bodies are measured off these same vertices, so this is float noise. */
  const DRAWN_INSIDE = 0.002;
  const zoneById = (id: string): InteractZone | undefined => library.interactZones().find((candidate) => candidate.id === id);
  const chipOf = (id: string): ZoneAction | undefined => zoneById(id)?.actions?.().find((action) => action.id === PRIMARY_ACTION);
  const dex = (): { readonly discovered: boolean; readonly count: number } => {
    const entry = gameStore.get().collection[DRAGON_FRIEND_SECRET];
    return { discovered: entry?.discovered === true, count: entry?.count ?? 0 };
  };
  /** Every drawn point of a model this frame, room-local, outlines included. */
  const drawn = (root: Object3D, visit: (point: Vector3) => void): void => visiblePoints(root, visit, library.roomRoot);
  /**
   * How far the furthest drawn point of `root` stands outside `box` — negative:
   * every one is inside, by that much. **+Infinity when nothing was drawn to
   * measure** (a hidden root, a detached model): an empty sample must fail,
   * never pass as "nothing outside" (the Step-13 re-review).
   */
  const furthestOut = (root: Object3D, box: BoxFootprint): number => {
    let worst = -Infinity;
    let points = 0;
    drawn(root, (point) => {
      points += 1;
      worst = Math.max(worst, outsideBox(box, point.x, point.z));
    });
    return points > 0 ? worst : Infinity;
  };
  /** The furthest a drawn point of `root` reaches from `at` in plan — +Infinity when nothing was drawn to measure. */
  const reachFrom = (root: Object3D, at: LocalPoint): number => {
    let reach = 0;
    let points = 0;
    drawn(root, (point) => {
      points += 1;
      reach = Math.max(reach, Math.hypot(point.x - at.x, point.z - at.z));
    });
    return points > 0 ? reach : Infinity;
  };
  /** Sampled frames each "drawn is solid" clause must have measured, at the least. */
  const MIN_SAMPLES = 10;
  /** A model's drawn plan this frame, as a box turned to `facing` about `at` — measured off its vertices, never its collider. */
  const drawnBox = (root: Object3D, at: LocalPoint, facing: number): BoxFootprint => {
    const yaw = (facing * Math.PI) / 180;
    let minA = Infinity;
    let maxA = -Infinity;
    let minO = Infinity;
    let maxO = -Infinity;
    drawn(root, (point) => {
      const dx = point.x - at.x;
      const dz = point.z - at.z;
      const along = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const out = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      minA = Math.min(minA, along);
      maxA = Math.max(maxA, along);
      minO = Math.min(minO, out);
      maxO = Math.max(maxO, out);
    });
    const ca = (minA + maxA) / 2;
    const co = (minO + maxO) / 2;
    return { x: at.x + ca * Math.cos(yaw) + co * Math.sin(yaw), z: at.z - ca * Math.sin(yaw) + co * Math.cos(yaw), facing, halfLength: (maxA - minA) / 2, halfDepth: (maxO - minO) / 2 };
  };
  /** Glowing sprites showing under `parent` in `colour` — the dragon's warm puffs, the cat's pink hearts. */
  const spritesUp = (parent: Object3D, colour: number): number =>
    parent.children.filter((object) => object instanceof Sprite && object.visible && (object.material as SpriteMaterial).map === glowTexture(colour)).length;
  let worstDragonDrawn = -Infinity;
  let dragonSamples = 0;
  const sampleDragon = (): void => {
    dragonSamples += 1;
    worstDragonDrawn = Math.max(worstDragonDrawn, furthestOut(den.dragon.root, den.dragonFootprint));
  };

  // ------------------------------------------------------------- DEX first: a child who has never met it.
  const guardDistance = Math.hypot(GUARD_DEN_SPOT.x - nest.x, GUARD_DEN_SPOT.z - nest.z);
  if (guardDistance <= DRAGON_MEET_RADIUS) {
    say(
      dex().discovered,
      `GUARD's walk into the den at (${GUARD_DEN_SPOT.x}, ${GUARD_DEN_SPOT.z}), ${guardDistance.toFixed(2)} m from the nest (the meeting's ${DRAGON_MEET_RADIUS}), already met the baby dragon: Dragon friend is in the collection (${dex().discovered})`,
    );
  } else {
    note(`GUARD's den spot is ${guardDistance.toFixed(2)} m from the nest, outside the meeting's ${DRAGON_MEET_RADIUS}: nothing asked of that visit`);
  }
  // Taken back out of the collection — check-side, the store's own entry — so
  // the CONTROL and the meeting below start from a child who never met it.
  delete (gameStore.get().collection as Record<string, unknown>)[DRAGON_FRIEND_SECRET];
  child.enter();
  const lineBefore = library.lastCreatureLine;
  for (let i = 0; i < 60; i += 1) child.step();
  const unoffered = zoneById(DRAGON_ZONE_ID) === undefined;
  say(
    !dex().discovered && !library.denOpen && unoffered && library.lastCreatureLine === lineBefore && !den.metThisVisit,
    `CONTROL: 60 frames at the arrival with the leaf shut, the baby dragon is not met (Dragon friend: ${dex().discovered}), says nothing new, and its Say hi zone is ${unoffered ? 'not offered' : 'OFFERED'}`,
  );
  // CONTROL 2, one variable from the meeting: the den open and she in it, at
  // its doorway stand — outside the meeting's radius. Not met, so the
  // meeting below is the radius's doing, not the den's being open.
  library.openDenInstantly();
  child.stand(LIBRARY_DEN_DOORWAY_STAND.x, LIBRARY_DEN_DOORWAY_STAND.z, LIBRARY_DEN_DOORWAY_STAND.facing);
  for (let i = 0; i < 60; i += 1) child.step();
  const doorwayDistance = Math.hypot(LIBRARY_DEN_DOORWAY_STAND.x - nest.x, LIBRARY_DEN_DOORWAY_STAND.z - nest.z);
  say(
    library.denOpen && doorwayDistance > DRAGON_MEET_RADIUS && !dex().discovered && !den.metThisVisit,
    `CONTROL 2: 60 frames in the open den at its doorway stand, ${doorwayDistance.toFixed(2)} m from the nest (the meeting's ${DRAGON_MEET_RADIUS}): ` +
      `the den is open (${library.denOpen}) and the dragon is not met (Dragon friend: ${dex().discovered}, met this visit: ${den.metThisVisit})`,
  );
  // "Say hi!" and the meeting share one owner (`dragonCanMeet`): no chip at the
  // doorway stand, none a step outside the meeting's radius (where the stand's
  // 2.2 m reach once offered it, PR #739's QA), and both on the same frame.
  /** "Say hi!" drawn for her where she stands: offered, and her feet within the zone's reach of its stand (`Selection.withinReach`). */
  const sayHiUp = (): boolean => {
    const zone = zoneById(DRAGON_ZONE_ID);
    if (!zone || !chipOf(DRAGON_ZONE_ID)) return false;
    return reachDistance(zone, player.position.x, player.position.z) <= standRadiusOf(zone);
  };
  const doorwayChip = sayHiUp() ? 'up' : undefined;
  const outside = { x: nest.x + DRAGON_MEET_RADIUS + 0.1, z: nest.z };
  child.stand(outside.x, outside.z, 270);
  for (let i = 0; i < 10; i += 1) child.step();
  const outsideChip = sayHiUp() ? 'up' : undefined;
  const outsideMet = den.metThisVisit;
  // And the geometry that makes it so for every spot, not just these two:
  // the chip's whole reach round its stand lies inside the meeting's circle.
  const zoneNow = zoneById(DRAGON_ZONE_ID);
  const reachCentreOff = zoneNow ? reachDistance(zoneNow, OX + nest.x, OZ + nest.z) : Infinity;
  const reachEdge = zoneNow ? reachCentreOff + standRadiusOf(zoneNow) : Infinity;
  const standInReach = zoneNow ? reachDistance(zoneNow, zoneNow.standX, zoneNow.standZ) + ARRIVE_RADIUS <= standRadiusOf(zoneNow) : false;
  say(
    reachEdge <= DRAGON_MEET_RADIUS + 1e-9 && standInReach,
    `the chip's reach lies inside the meeting: measured ${reachCentreOff.toFixed(2)} m from the nest's middle, ${zoneNow ? standRadiusOf(zoneNow).toFixed(2) : '?'} m round it, ` +
      `so out to ${reachEdge.toFixed(2)} m, within the meeting's ${DRAGON_MEET_RADIUS.toFixed(2)} m; and a tapped walk to its stand lands in reach (${standInReach})`,
  );
  say(
    doorwayChip === undefined && outsideChip === undefined && !outsideMet && libraryDenContains(outside.x, outside.z),
    `no "Say hi!" before the meeting: at the doorway stand ${doorwayChip ? 'OFFERED' : 'none'}; at (${outside.x.toFixed(2)}, ${outside.z.toFixed(2)}), ` +
      `${(DRAGON_MEET_RADIUS + 0.1).toFixed(2)} m from the nest (a step past the meeting's ${DRAGON_MEET_RADIUS.toFixed(2)}), ${outsideChip ? 'OFFERED' : 'none'} and not met (${outsideMet})`,
  );
  child.stand(LIBRARY_DRAGON_STAND.x, LIBRARY_DRAGON_STAND.z, LIBRARY_DRAGON_STAND.facing);
  const puffsBefore = den.puffsSoFar;
  child.step();
  const standDistance = Math.hypot(LIBRARY_DRAGON_STAND.x - nest.x, LIBRARY_DRAGON_STAND.z - nest.z);
  say(
    dex().discovered && dex().count === 1 && library.lastCreatureLine === lines.dragon.firstHello && den.puffsSoFar === puffsBefore + 1 && library.denOpen,
    `stood ${LIBRARY_DRAGON_STAND.what} (${standDistance.toFixed(2)} m from the nest, inside ${DRAGON_MEET_RADIUS}), one frame later it is met: Dragon friend discovered (count ${dex().count}), ` +
      `it says '${library.lastCreatureLine}' (wanted '${lines.dragon.firstHello}') and puffs (${den.puffsSoFar - puffsBefore}); the guard opened the leaf the same frame (${library.denOpen})`,
  );
  const dragonZone = zoneById(DRAGON_ZONE_ID);
  const sayHi = chipOf(DRAGON_ZONE_ID);
  const dragonStandOff = dragonZone ? Math.hypot(dragonZone.standX - (OX + LIBRARY_DRAGON_STAND.x), dragonZone.standZ - (OZ + LIBRARY_DRAGON_STAND.z)) : Infinity;
  const dragonReach = dragonZone ? Math.hypot(player.position.x - dragonZone.standX, player.position.z - dragonZone.standZ) : Infinity;
  say(
    !!dragonZone && sayHi?.label === LIBRARY_CHIPS.sayHi && dragonZone.verb === 'Say hi' && dragonZone.highlight?.object === den.dragon.root && dragonStandOff < 1e-9 && dragonReach <= standRadiusOf(dragonZone),
    `with the leaf open '${DRAGON_ZONE_ID}' offers '${sayHi?.label ?? 'nothing'}' (wanted '${LIBRARY_CHIPS.sayHi}'), verb '${dragonZone?.verb ?? '?'}', its stand ${dragonStandOff.toFixed(3)} m off the layout's, ` +
      `she ${dragonReach.toFixed(2)} m from it (reach ${dragonZone ? standRadiusOf(dragonZone) : '?'}), the rainbow ${dragonZone?.highlight?.object === den.dragon.root ? 'rings' : 'does NOT ring'} the dragon`,
  );

  // ------------------------------------------------------------- Say hi on the keys, from every side.
  // A child walks up to the dragon on the stick from every bearing the den
  // has room for, until she is pressed against its nest or its body, and the
  // chip must be up there — not only at its one stand (PR #739's QA round 2:
  // on arrow keys it almost never came). Starts 2.6 m out, on the den's floor
  // and clear of everything; a bearing with no such start is counted, not run.
  {
    const startOut = 2.6;
    const approaches: string[] = [];
    const missed: string[] = [];
    let skipped = 0;
    const bearings = 32;
    for (let k = 0; k < bearings; k += 1) {
      const angle = (k / bearings) * 2 * Math.PI;
      // The farthest clear start on this bearing, from startOut in towards the nest.
      let from: LocalPoint | null = null;
      for (let out = startOut; out >= 1.6 && !from; out -= 0.2) {
        const at = { x: nest.x + Math.sin(angle) * out, z: nest.z + Math.cos(angle) * out };
        if (libraryDenContains(at.x, at.z) && roomFor(physics, OX + at.x, OZ + at.z, LIBRARY_FLOOR_Y)) from = at;
      }
      if (!from) {
        skipped += 1;
        continue;
      }
      child.stand(from.x, from.z);
      child.step();
      for (let i = 0; i < Math.round(2.5 / CHILD_DT); i += 1) {
        const at = child.room();
        child.step(child.towards(nest.x - at.x, nest.z - at.z, false));
      }
      for (let i = 0; i < 10; i += 1) child.step();
      const at = child.room();
      const off = Math.hypot(at.x - nest.x, at.z - nest.z);
      const label = `${Math.round((k * 360) / bearings)}° (stopped ${off.toFixed(2)} m from the nest's middle)`;
      approaches.push(label);
      if (!sayHiUp() || !den.metThisVisit) missed.push(`${label}: chip ${sayHiUp() ? 'up' : 'NOT up'}, met ${den.metThisVisit}`);
    }
    say(
      approaches.length >= 5 && missed.length === 0,
      `walked up to the dragon on the keys from ${approaches.length} bearings (${skipped} had no clear start in the den — the nest is in its corner, the long book beside it; at least 5 wanted), each until pressed against it, ${approaches.join(", ")}: ` +
        `"Say hi!" up and the dragon met at ${approaches.length - missed.length} of them${missed.length ? ` — NOT at ${missed.join('; ')}` : ''}`,
    );
    child.stand(LIBRARY_DRAGON_STAND.x, LIBRARY_DRAGON_STAND.z, LIBRARY_DRAGON_STAND.facing);
    for (let i = 0; i < 10; i += 1) child.step();
  }

  // ------------------------------------------------------------- Say hi, and the puff it brings.
  sayHi?.run();
  const firstHi = library.lastCreatureLine;
  const pressedAt = child.frames;
  let peakEarly = 0;
  let warmUp = 0;
  for (let i = 0; i < Math.round(3 / CHILD_DT); i += 1) {
    child.step();
    if ((child.frames - pressedAt) * CHILD_DT <= 0.7) peakEarly = Math.max(peakEarly, den.bellyGlow);
    warmUp = Math.max(warmUp, spritesUp(library.denRoot, PALETTE.fairyWarm));
    if (i % 6 === 0) sampleDragon();
  }
  const settled = den.bellyGlow;
  chipOf(DRAGON_ZONE_ID)?.run();
  const secondHi = library.lastCreatureLine;
  say(
    firstHi === lines.dragon.hi[0] && secondHi === lines.dragon.hi[1] && dex().discovered && dex().count === 1,
    `Say hi twice: '${firstHi}', then '${secondHi}' (its answers, in order), and still one discovery (count ${dex().count})`,
  );
  say(
    peakEarly > 1.0 && Math.abs(settled - DRAGON_BELLY_REST_GLOW) <= 0.01,
    `the puff: the belly's warm glow reaches ${peakEarly.toFixed(3)} within 0.7 s (over 1.0: ${DRAGON_BELLY_REST_GLOW} + ${DRAGON_PUFF_GLOW} at the height of its ${DRAGON_PUFF_SECONDS} s) ` +
      `and is back to ${settled.toFixed(3)} 3 s on (${DRAGON_BELLY_REST_GLOW} ± 0.01)`,
  );
  say(warmUp >= 1, `warm sprites rise from its mouth: up to ${warmUp} showing at once during the puff`);
  const beforeIdle = den.puffsSoFar;
  let idleAfter = Number.NaN;
  for (let i = 0; i < Math.round(20 / CHILD_DT); i += 1) {
    child.step();
    if (Number.isNaN(idleAfter) && den.puffsSoFar > beforeIdle) idleAfter = (i + 1) * CHILD_DT;
    if (i % 6 === 0) sampleDragon();
  }
  say(
    den.puffsSoFar > beforeIdle,
    `left alone, it puffs by itself: the first idle puff ${Number.isNaN(idleAfter) ? 'NEVER came' : `${idleAfter.toFixed(1)} s after the last`}, ${den.puffsSoFar - beforeIdle} in 20 s (its stream draws 9–14 s)`,
  );

  // ------------------------------------------------------------- The head turns to her side, within its look radius.
  const yaw = (nest.facing * Math.PI) / 180;
  const sideSpot = (side: number): LocalPoint => ({ x: nest.x + Math.sin(yaw + side * 0.5) * 2, z: nest.z + Math.cos(yaw + side * 0.5) * 2 });
  const turnAt = (spot: LocalPoint): number => {
    child.stand(spot.x, spot.z, ((yaw + Math.PI) * 180) / Math.PI);
    for (let i = 0; i < Math.round(1.5 / CHILD_DT); i += 1) {
      child.step();
      if (i % 6 === 0) sampleDragon();
    }
    return den.headTurn;
  };
  const toLeft = sideSpot(1);
  const toRight = sideSpot(-1);
  const spotsFit = [toLeft, toRight].every((spot) => libraryDenContains(spot.x, spot.z) && roomFor(physics, OX + spot.x, OZ + spot.z, LIBRARY_FLOOR_Y));
  const turnLeft = turnAt(toLeft);
  const turnRight = turnAt(toRight);
  const farDistance = Math.hypot(LIBRARY_DEN_DOORWAY_STAND.x - nest.x, LIBRARY_DEN_DOORWAY_STAND.z - nest.z);
  const turnFar = turnAt(LIBRARY_DEN_DOORWAY_STAND);
  say(
    spotsFit && 0.5 <= DRAGON_HEAD_TURN_LIMIT && 2 <= DRAGON_LOOK_RADIUS && Math.abs(turnLeft - 0.5) < 0.05 && Math.abs(turnRight + 0.5) < 0.05 && farDistance > DRAGON_LOOK_RADIUS && Math.abs(turnFar) < 0.05,
    `its head follows her: 2 m off its nose 0.5 rad to one side it turns ${turnLeft.toFixed(3)} rad, to the other ${turnRight.toFixed(3)} (±0.5 wanted, its limit ${DRAGON_HEAD_TURN_LIMIT}); ` +
      `${farDistance.toFixed(2)} m away (${LIBRARY_DEN_DOORWAY_STAND.what}, past its ${DRAGON_LOOK_RADIUS} m) it looks straight ahead (${turnFar.toFixed(3)})`,
  );

  // ------------------------------------------------------------- SOLID: four bodies, each its own shape.
  // #891: each is a solid made from its own drawing — the hull round it — so
  // its shape is its drawing's, and its top the drawing's highest point, read
  // back off the collider the physics world built.
  const solidNamed = (what: string): Solid | undefined => {
    const found = library.solids.find((solid) => solid.what === what)?.solid;
    return found instanceof Solid ? found : undefined;
  };
  const nestSolid = solidNamed(DRAGON_NEST_SOLID);
  const dragonSolid = solidNamed(DRAGON_SOLID);
  const pileSolid = solidNamed(CAT_PILE_SOLID);
  const catSolid = solidNamed(CAT_SOLID);
  const hull = physics.R.ShapeType.ConvexPolyhedron;
  const shapeOf = (solid: Solid | undefined): string =>
    !solid ? 'MISSING' : !solid.collider ? 'NOT BUILT' : solid.collider.shapeType() === hull ? 'the hull of its drawing' : `shape ${solid.collider.shapeType()}`;
  say(
    [nestSolid, dragonSolid, pileSolid, catSolid].every((solid) => solid?.collider?.shapeType() === hull),
    `four bodies, each its own shape: '${DRAGON_NEST_SOLID}' ${shapeOf(nestSolid)}, '${DRAGON_SOLID}' ${shapeOf(dragonSolid)}, ` +
      `'${CAT_PILE_SOLID}' ${shapeOf(pileSolid)}, '${CAT_SOLID}' ${shapeOf(catSolid)}`,
  );
  const nestTopSolid = solidTop(nestSolid?.collider);
  const dragonTopSolid = solidTop(dragonSolid?.collider);
  const pileTopSolid = solidTop(pileSolid?.collider);
  const catTopSolid = solidTop(catSolid?.collider);
  say(
    den.nestTop <= BUILDING_STEP_UP &&
      Math.abs(nestTopSolid - den.nestTop) <= 0.002 &&
      dragonTopSolid > BUILDING_STEP_UP &&
      Math.abs(dragonTopSolid - den.dragonTop) <= 0.002 &&
      cat.pileTop > BUILDING_STEP_UP &&
      Math.abs(pileTopSolid - cat.pileTop) <= 0.002 &&
      Math.abs(catTopSolid - cat.catRestTop) <= 0.002 &&
      cat.catTop >= cat.catRestTop,
    `their tops, the solids' against the models' (2 mm allowed): the nest's books ${nestTopSolid.toFixed(3)} m against ${den.nestTop.toFixed(3)} (a step: ${BUILDING_STEP_UP}); ` +
      `the dragon ${dragonTopSolid.toFixed(3)} m to its horns against ${den.dragonTop.toFixed(3)}; the pile ${pileTopSolid.toFixed(3)} m against ${cat.pileTop.toFixed(3)}; ` +
      `the cat ${catTopSolid.toFixed(3)} m to her ears at rest against ${cat.catRestTop.toFixed(3)} (her hull is her drawing at rest; over every pose, head lifted, she reaches ${cat.catTop.toFixed(3)})`,
  );
  sampleDragon();
  const nestReach = reachFrom(den.nest.root, nest);
  const pileOut = furthestOut(cat.pile.root, cat.pileFootprint);
  const catOut = furthestOut(cat.cat.root, cat.catFootprint);
  say(
    dragonSamples >= MIN_SAMPLES && worstDragonDrawn <= DRAWN_INSIDE && nestReach <= den.nestRadius + DRAWN_INSIDE && pileOut <= DRAWN_INSIDE && catOut <= DRAWN_INSIDE,
    `drawn is solid: the dragon's furthest drawn point over ${dragonSamples} sampled frames of its life (turning, flicking, breathing, puffing) is ${worstDragonDrawn.toFixed(4)} m outside its body; ` +
      `the nest reaches ${nestReach.toFixed(3)} m (its disc ${den.nestRadius.toFixed(3)}); the pile ${pileOut.toFixed(4)} and the cat ${catOut.toFixed(4)} m outside theirs (at most ${DRAWN_INSIDE})`,
  );
  putMarcherAway();
  const seen = fill(physics, OX + LIBRARY_ARRIVAL.x, OZ + LIBRARY_ARRIVAL.z);
  const middles: { readonly what: string; readonly at: LocalPoint }[] = [
    { what: 'the baby dragon', at: den.dragonFootprint },
    { what: "the dragon's nest", at: nest },
    { what: "the cat's pile", at: cat.pileFootprint },
    { what: 'the library cat', at: cat.catFootprint },
  ];
  const reachedMiddles = middles.filter((middle) => reachedAt(seen, OX + middle.at.x, OZ + middle.at.z));
  say(
    reachedMiddles.length === 0,
    `with the leaf open the fill from the arrival reaches none of their middles: ${reachedMiddles.map((middle) => `${middle.what} IS reached`).join(', ') || `${middles.length} of ${middles.length} unreached`}`,
  );
  /**
   * Bodies marched at a drawn plan from sixteen bearings at both strides, with
   * her feet at `feet`: the deepest a body's edge got into it, by `depth`,
   * **at any step of the way** — not only where the march ended. These plans
   * are small: a body that walks straight through a missing solid ends a
   * metre past it, clear on its far side, and an end-only reading would call
   * that a pass (it did, the first time `LIBRARY_CHECK_REMOVE='the library
   * cat'` was run).
   */
  const marchedAt = (centre: LocalPoint, reach: number, feet: number, depth: (at: LocalPoint, feetAt: Vector3) => number): { marches: number; skipped: number; deepest: number } => {
    let marches = 0;
    let skipped = 0;
    let deepest = -Infinity;
    const out = reach + 2.2;
    for (let b = 0; b < 16; b += 1) {
      const angle = (b / 16) * Math.PI * 2;
      const sx = centre.x + Math.cos(angle) * out;
      const sz = centre.z + Math.sin(angle) * out;
      if (!onFloor(sx, sz) || !physics.standsClear({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, OX + sx, LIBRARY_FLOOR_Y + feet + FEET_LIFT, OZ + sz, { people: false })) {
        skipped += 1;
        continue;
      }
      for (const step of [0.05, PLAYER_LONGEST_STEP]) {
        marches += 1;
        // Her body walked from the floor, or held at `feet` (a flier's, {@link fly}), every frame's feet measured.
        const body = marcher(physics);
        const from = new Vector3(OX + sx, LIBRARY_FLOOR_Y + feet, OZ + sz);
        const ux = (centre.x - sx) / out;
        const uz = (centre.z - sz) / out;
        if (feet < FEET_LIFT) {
          march(physics, from, new Vector3(OX + centre.x, 0, OZ + centre.z), step, out + 1, (p) => {
            deepest = Math.max(deepest, depth({ x: p.x - OX, z: p.z - OZ }, p));
          });
        } else {
          body.body.place(from.x, from.y, from.z);
          for (let t = 0; t < out + 1; t += step) {
            body.step(ux * step, uz * step, strideFrame(step), { gravity: 0 });
            deepest = Math.max(deepest, depth({ x: body.feet.x - OX, z: body.feet.z - OZ }, body.feet));
          }
        }
      }
    }
    return { marches, skipped, deepest };
  };
  const dragonDrawn = drawnBox(den.dragon.root, nest, nest.facing);
  const pileDrawn = drawnBox(cat.pile.root, LIBRARY_CAT_PILE, LIBRARY_CAT_PILE.facing);
  const catDrawn = drawnBox(cat.cat.root, LIBRARY_CAT_PILE, LIBRARY_CAT_PILE.facing);
  // **Measured on the drawn meshes, not on a plan box or a bounding disc** (9 Dec 2026, seed 5): a hull of a
  // dragon with wings and a tail is nothing like the box round it — her edge ended 0.431 / 0.366 m inside the
  // dragon's box, 0.118 / 0.397 m inside the cat's, with a body that was resting a skin off the drawing the whole
  // time. Her capsule's axis against the creature's body meshes in the scene (outlines, `renderOrder < 0`, left
  // out), as the rolled armchairs are measured (`capsuleDepth`): a skin or two is on it, more is in it.
  const dragonMesh = bodyTriangles(den.nest.root, den.dragon.root);
  const catMesh = bodyTriangles(cat.pile.root, cat.cat.root);
  say(dragonMesh.length > 500 && catMesh.length > 500, `the creatures' drawn body meshes were found: the dragon and its nest ${dragonMesh.length} triangles, the cat and her pile ${catMesh.length} (outlines left out)`);
  const atNest = marchedAt(nest, nestReach, 0, (_end, feetAt) => capsuleDepth(dragonMesh, feetAt));
  const atDragon = marchedAt(dragonDrawn, Math.hypot(dragonDrawn.halfLength, dragonDrawn.halfDepth), den.nestTop, (_end, feetAt) => capsuleDepth(dragonMesh, feetAt));
  const atPile = marchedAt(pileDrawn, Math.hypot(pileDrawn.halfLength, pileDrawn.halfDepth), 0, (_end, feetAt) => capsuleDepth(catMesh, feetAt));
  const atCat = marchedAt(catDrawn, Math.hypot(catDrawn.halfLength, catDrawn.halfDepth), cat.pileTop, (_end, feetAt) => capsuleDepth(catMesh, feetAt));
  const marched = [
    { what: "the dragon's nest, from the floor", run: atNest, least: 4 },
    { what: `the dragon, up on its nest's top (${den.nestTop.toFixed(2)} m)`, run: atDragon, least: 4 },
    { what: "the cat's pile, from the floor", run: atPile, least: 16 },
    { what: `the cat, up on her pile's top (${cat.pileTop.toFixed(2)} m)`, run: atCat, least: 16 },
  ];
  for (const { what, run, least } of marched) {
    say(
      run.marches >= least && run.deepest <= MESH_ALLOWANCE,
      `${run.marches} marches at ${what} from 16 bearings at 5 cm and the sprint stride (${run.skipped} starts skipped: off the floor or in a solid; at least ${least} wanted): ` +
        `deepest a body's edge got into its drawn mesh ${run.deepest.toFixed(3)} m, allowance ${MESH_ALLOWANCE.toFixed(3)}`,
    );
  }

  // ------------------------------------------------------------- Nobody stands on a dragon or a cat: the real child jumps at both.
  // `wide-creature-tops` (#891): the dragon and the cat each made a box round
  // its drawing — a flat top as wide as it is — in place of its hull.
  const wide = mutating('wide-creature-tops');
  const wideBoxes: Solid[] = [];
  if (wide) {
    for (const [solid, drawing, what] of [
      [den.dragonSolid, den.dragon.root, DRAGON_SOLID],
      [cat.catSolid, cat.cat.root, CAT_SOLID],
    ] as const) {
      physics.removeSolid(solid);
      wideBoxes.push(physics.solid(drawing, 'box', `${what} (wide-creature-tops)`));
    }
    physics.flush();
    note("MADE the dragon's and the cat's solids boxes round their drawings (flat tops) on purpose — the jumps must land her on them, and this run must go red");
  }
  interface Jumps {
    tried: number;
    skipped: number;
    onTop: number;
    wedged: number;
    aloft: number;
    inside: number;
    leftRoom: number;
    seatTrials: number;
    seatFrames: number;
    first: string;
  }
  const jumpAt = (centre: LocalPoint, seatReach: number, seatTop: number, onSeat: (at: LocalPoint) => boolean, body: BoxFootprint, top: number): Jumps => {
    const jumps: Jumps = { tried: 0, skipped: 0, onTop: 0, wedged: 0, aloft: 0, inside: 0, leftRoom: 0, seatTrials: 0, seatFrames: 0, first: '' };
    const inDen = libraryDenContains(centre.x, centre.z);
    const touch = seatReach + PLAYER_RADIUS + 0.05;
    for (const sprint of [false, true]) {
      for (let b = 0; b < 16; b += 1) {
        const angle = (b / 16) * Math.PI * 2;
        const from = sprint ? touch + 1.5 : touch;
        const sx = centre.x + Math.cos(angle) * from;
        const sz = centre.z + Math.sin(angle) * from;
        if (libraryDenContains(sx, sz) !== inDen || !onFloor(sx, sz) || !roomFor(physics, OX + sx, OZ + sz, LIBRARY_FLOOR_Y)) {
          jumps.skipped += 1;
          continue;
        }
        jumps.tried += 1;
        child.stand(sx, sz, (Math.atan2(centre.x - sx, centre.z - sz) * 180) / Math.PI);
        for (let i = 0; i < 6; i += 1) child.step();
        const go = child.towards(centre.x - sx, centre.z - sz, sprint);
        let jumpedAt = -1;
        let onTop = 0;
        let seat = 0;
        for (let i = 0; i < Math.round(3 / CHILD_DT); i += 1) {
          const here = child.room();
          if (jumpedAt < 0 && (!sprint || Math.hypot(here.x - centre.x, here.z - centre.z) <= touch + 0.4)) {
            child.input.pressVirtual('jump');
            jumpedAt = i;
          }
          child.step(jumpedAt < 0 || i - jumpedAt < Math.round(0.5 / CHILD_DT) ? go : undefined);
          const feetNow = player.position.y - LIBRARY_FLOOR_Y; // flat-ok: her height over the reading room's own flat floor, off the sphere
          const at = child.room();
          if (!player.isAirborne && feetNow >= top - 0.05) onTop += 1;
          if (!player.isAirborne && Math.abs(feetNow - seatTop) < 0.02 && onSeat(at)) seat += 1;
        }
        const end = child.room();
        // Wedged: her body, where she ended, touching a solid (#891: asked of
        // the physics world, past her own capsule and the people about).
        const wedged = !world.physics.standsClear({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, player.position.x, player.position.y, player.position.z, {
          exclude: (player as unknown as { body: CharacterBody }).body.collider,
          people: false,
        });
        // Inside it: within its drawn plan and below its top — up on its top
        // is not inside it.
        const endFeet = player.position.y - LIBRARY_FLOOR_Y; // flat-ok: her height over the reading room's own flat floor, off the sphere
        const inside = outsideBox(body, end.x, end.z) < 0 && endFeet < top - 0.05;
        if (onTop > 0) jumps.onTop += 1;
        if (wedged) jumps.wedged += 1;
        if (player.isAirborne) jumps.aloft += 1;
        if (inside) jumps.inside += 1;
        if (seat > 0) {
          jumps.seatTrials += 1;
          jumps.seatFrames += seat;
        }
        if (!jumps.first && (wedged || player.isAirborne || inside)) {
          jumps.first = `${sprint ? 'a sprint' : 'a jump from beside it'} from (${sx.toFixed(2)}, ${sz.toFixed(2)}): ${onTop} frame(s) standing on its top, ended at (${end.x.toFixed(2)}, ${end.z.toFixed(2)}) wedged ${wedged}, airborne ${player.isAirborne}`;
        }
        if (!library.playerIsInside) {
          jumps.leftRoom += 1;
          child.enter();
          if (inDen) library.openDenInstantly();
        }
      }
    }
    return jumps;
  };
  const dragonJumps = jumpAt(nest, den.nestRadius, den.nestTop, (at) => Math.hypot(at.x - nest.x, at.z - nest.z) <= den.nestRadius, den.dragonFootprint, den.dragonTop);
  const pileReach = Math.hypot(cat.pileFootprint.halfLength, cat.pileFootprint.halfDepth);
  const catJumps = jumpAt(LIBRARY_CAT_PILE, pileReach, cat.pileTop, (at) => outsideBox(cat.pileFootprint, at.x, at.z) <= 0, cat.catFootprint, cat.catTop);
  // The boxes stay: a mutation run is red, and nothing after this measures the creatures' shapes.
  if (wide) note(`the wide boxes (${wideBoxes.length}) are left in for the rest of this red run`);
  for (const [what, jumps, least] of [
    ['the baby dragon', dragonJumps, 8],
    ['the library cat', catJumps, 20],
  ] as const) {
    // #891, Jim's ruling (8 Dec): everyone is solid, and she stands on
    // whatever she can get up onto — "as few special rules as possible". The
    // old rule that a creature's crown refuses her is gone with the old
    // engine; up on its top is counted, not failed. What a jump must never
    // do is the same as for any solid: leave her in it, stuck to it, or
    // hanging in the air.
    say(
      jumps.tried >= least && jumps.wedged === 0 && jumps.aloft === 0 && jumps.inside === 0,
      `nobody gets into ${what}: ${jumps.tried} real jumps at it from 16 bearings, from beside it and from a sprint (${jumps.skipped} starts skipped: in a wall or another solid; at least ${least} wanted) — ` +
        `${jumps.wedged} left her wedged, ${jumps.aloft} left her in the air, ${jumps.inside} ended inside it (in its plan, under its top); ${jumps.onTop} stood her up on its top, which is allowed${jumps.first ? `; first: ${jumps.first}` : ''}`,
    );
  }
  note(
    `the jumps' seats: the dragon's nest held her ${dragonJumps.seatFrames} frame(s) in ${dragonJumps.seatTrials} of ${dragonJumps.tried} jumps before its dragon pushed her off; ` +
      `the cat's pile ${catJumps.seatFrames} frame(s) in ${catJumps.seatTrials} of ${catJumps.tried}; ${dragonJumps.leftRoom + catJumps.leftRoom} jump(s) carried her out of the room`,
  );

  // ------------------------------------------------------------- CAT: Pet the cat!
  child.stand(LIBRARY_CAT_STAND.x, LIBRARY_CAT_STAND.z, LIBRARY_CAT_STAND.facing);
  child.run(0.4);
  const catZone = zoneById(CAT_ZONE_ID);
  const pet = chipOf(CAT_ZONE_ID);
  const catStandOff = catZone ? Math.hypot(catZone.standX - (OX + LIBRARY_CAT_STAND.x), catZone.standZ - (OZ + LIBRARY_CAT_STAND.z)) : Infinity;
  const catReach = catZone ? Math.hypot(player.position.x - catZone.standX, player.position.z - catZone.standZ) : Infinity;
  say(
    !!catZone && pet?.label === LIBRARY_CHIPS.pet && catZone.verb === 'Pet' && catZone.highlight?.object === cat.group && catStandOff < 1e-9 && catReach <= standRadiusOf(catZone),
    `stood ${LIBRARY_CAT_STAND.what}, '${CAT_ZONE_ID}' offers '${pet?.label ?? 'nothing'}' (wanted '${LIBRARY_CHIPS.pet}'), verb '${catZone?.verb ?? '?'}', its stand ${catStandOff.toFixed(3)} m off the layout's, ` +
      `she ${catReach.toFixed(2)} m from it (reach ${catZone ? standRadiusOf(catZone) : '?'}), the rainbow ${catZone?.highlight?.object === cat.group ? 'rings' : 'does NOT ring'} the cat and her pile`,
  );
  const { earL, earR, head } = cat.cat;
  const restEarL = earL.rotation.z;
  const restEarR = earR.rotation.z;
  // Her face: the head's front-most drawn point, in the head's own frame, followed into the room.
  const nose = new Vector3(0, 0, -Infinity);
  visiblePoints(head, (point) => {
    if (point.z > nose.z) nose.copy(point);
  }, head);
  const faceY = (): number => {
    head.updateWorldMatrix(true, false);
    return head.localToWorld(nose.clone()).y;
  };
  let restFace = -Infinity;
  for (let i = 0; i < 30; i += 1) {
    child.step();
    restFace = Math.max(restFace, faceY());
  }
  const restFaceShown = cat.cat.face;
  const petsBefore = cat.pets;
  pet?.run();
  const purred = library.lastCreatureLine;
  let earMoved = 0;
  let faceRise = -Infinity;
  let happyAt1 = false;
  let asleepBy3 = false;
  let hearts = 0;
  let secondPressChanged = true;
  let worstCatDrawn = -Infinity;
  let catSamples = 0;
  let heartTop = -Infinity;
  let heartFrames = 0;
  for (let i = 0; i < Math.round(3.2 / CHILD_DT); i += 1) {
    if (i === Math.round(0.2 / CHILD_DT)) {
      const pets = cat.pets;
      const line = library.lastCreatureLine;
      chipOf(CAT_ZONE_ID)?.run();
      secondPressChanged = cat.pets !== pets || library.lastCreatureLine !== line;
    }
    child.step();
    const t = (i + 1) * CHILD_DT;
    if (t <= 0.5) {
      earMoved = Math.max(earMoved, Math.abs(earL.rotation.z - restEarL), Math.abs(earR.rotation.z - restEarR));
      faceRise = Math.max(faceRise, faceY() - restFace); // flat-ok: her face's height over its own rest, both in the reading room's flat space
    }
    if (Math.abs(t - 1) < CHILD_DT / 2) happyAt1 = cat.cat.face === 'happy';
    if (Math.abs(t - 3) < CHILD_DT / 2) asleepBy3 = cat.cat.face === 'asleep';
    hearts = Math.max(hearts, spritesUp(library.roomRoot, PALETTE.markerPink));
    for (const heart of cat.hearts.sprites) {
      if (!heart.visible) continue;
      heartTop = Math.max(heartTop, heart.position.y + heart.scale.y / 2);
      heartFrames += 1;
    }
    if (i % 3 === 0) {
      catSamples += 1;
      worstCatDrawn = Math.max(worstCatDrawn, furthestOut(cat.cat.root, cat.catFootprint));
    }
  }
  say(
    restFaceShown === 'asleep' && cat.pets === petsBefore + 1 && earMoved > 0.1 && faceRise > 0.02,
    `asleep before (${restFaceShown}); Pet the cat! counts (${cat.pets - petsBefore}) and within 0.5 s an ear twitches ${earMoved.toFixed(3)} rad off its rest (over 0.1) ` +
      `and she lifts her face ${(faceRise * 100).toFixed(1)} cm (over 2) — the head's lift, ${PET_SECONDS} s of pet`,
  );
  say(happyAt1 && asleepBy3, `she is happy at 1.0 s (${happyAt1}) and asleep again by 3 s (${asleepBy3})`);
  say(
    (lines.cat.purr as readonly string[]).includes(purred ?? '') && hearts >= 1,
    `she purrs '${purred}' (one of ${lines.cat.purr.map((line) => `'${line}'`).join(', ')}) and pink hearts rise (up to ${hearts} at once)`,
  );
  // Her hearts rise clear of her bubble: the bubble's tail tip (its anchor,
  // `cat.bubbleAt`) over the top of every heart on every frame of their rise.
  const tailTip = cat.bubbleAt.y;
  say(
    heartFrames > 0 && heartTop < tailTip,
    `her hearts rise clear of her purr's bubble: the highest a heart's top reached over ${heartFrames} heart-frames is ${heartTop.toFixed(2)} m, ` +
      `under the bubble's tail tip at ${tailTip.toFixed(2)} m (${(tailTip - heartTop).toFixed(2)} m clear)`,
  );
  say(!secondPressChanged, `a second press 0.2 s in, inside her ${PET_GUARD_SECONDS} s guard, changes nothing (no second pet, no second line)`);
  say(catSamples >= MIN_SAMPLES && worstCatDrawn <= DRAWN_INSIDE, `drawn is solid while she is petted: her furthest drawn point over ${catSamples} sampled frames (at least ${MIN_SAMPLES}) is ${worstCatDrawn.toFixed(4)} m outside her body (at most ${DRAWN_INSIDE})`);

  // ------------------------------------------------------------- A visit later: hello again.
  say(library.requestEnterDoor(), 'out through /library-door');
  child.run(1.2);
  child.enter();
  child.stand(LIBRARY_DRAGON_STAND.x, LIBRARY_DRAGON_STAND.z, LIBRARY_DRAGON_STAND.facing);
  child.step();
  say(
    library.lastCreatureLine === lines.dragon.hello && dex().count === 1,
    `a visit later, at its stand again, it says '${library.lastCreatureLine}' (wanted '${lines.dragon.hello}') — still one discovery (count ${dex().count})`,
  );
  // Leave as found: in at the arrival, the leaf shut, the den hidden.
  child.enter();
  note(
    `CREATURES: the dragon's body (${den.dragonFootprint.x.toFixed(3)}, ${den.dragonFootprint.z.toFixed(3)}) ${(2 * den.dragonFootprint.halfLength).toFixed(3)} x ${(2 * den.dragonFootprint.halfDepth).toFixed(3)} facing ${den.dragonFootprint.facing}, ` +
      `top ${den.dragonTop.toFixed(3)} (crest ${den.dragonTopHalf.toFixed(3)}); its nest a disc r ${den.nestRadius.toFixed(3)} at (${nest.x}, ${nest.z}), top ${den.nestTop.toFixed(3)}; ` +
      `the pile (${cat.pileFootprint.x.toFixed(3)}, ${cat.pileFootprint.z.toFixed(3)}) ${(2 * cat.pileFootprint.halfLength).toFixed(3)} x ${(2 * cat.pileFootprint.halfDepth).toFixed(3)}, top ${cat.pileTop.toFixed(3)}; ` +
      `the cat (${cat.catFootprint.x.toFixed(3)}, ${cat.catFootprint.z.toFixed(3)}) ${(2 * cat.catFootprint.halfLength).toFixed(3)} x ${(2 * cat.catFootprint.halfDepth).toFixed(3)}, top ${cat.catTop.toFixed(3)} (crest ${cat.catTopHalf.toFixed(3)}); ` +
      `${child.frames} frames stepped so far`,
  );
}

/**
 * **THE DEN AT STORY TIME** (#719, the join; plan items 8 and 18) — the owl
 * cannot see into the hidden room, and the library's clock does not stop at
 * its doorway:
 *
 * 1. Story time carries on while she is in the den: a story called with her
 *    standing there is read to its end (gathering → reading → dispersing →
 *    idle, `told` one more, never aborted), she never leaves the den, and the
 *    clock counts down there afterwards.
 * 2. No "Shhh!" in the den: a jump and a sprint there (the den is too small to
 *    hold a run for long; stderr says how long), the owl at her desk and
 *    her cooldown run out, never shush. CONTROL: the same jump back in the
 *    room does.
 *
 * Proved red by hand: `Library.update` handing `false` for `unseen` (the
 * den's jump shushes: "1 shush").
 */
console.log('\nTHE DEN AT STORY TIME — a story read to its end while she is in the den, and no "Shhh!" in there:');
{
  const story = library.storyTime;
  if (!library.denOpen) library.openDenInstantly();
  const inDen = (): boolean => libraryDenContains(child.room().x, child.room().z);
  child.stand(LIBRARY_DRAGON_STAND.x, LIBRARY_DRAGON_STAND.z, LIBRARY_DRAGON_STAND.facing);
  child.step();
  // Story time: called now, read through, with her in the den the whole time.
  untilQuiet(10);
  story.holdClock(false);
  const toldBefore = story.told;
  library.requestStoryTime();
  const phases: StoryPhase[] = [];
  let leftDen = false;
  let frames = 0;
  const limit = Math.round(600 / CHILD_DT);
  for (; frames < limit; frames += 1) {
    child.step();
    leftDen ||= !inDen();
    if (phases[phases.length - 1] !== library.storyPhase) phases.push(library.storyPhase);
    if (story.told > toldBefore && library.storyPhase === 'idle') break;
  }
  const readThrough = ['gathering', 'reading', 'dispersing'].every((phase) => phases.includes(phase as StoryPhase));
  say(
    story.told === toldBefore + 1 && readThrough && !leftDen,
    `a story called with her in the den is read to its end: phases ${phases.join(' → ')} over ${(frames * CHILD_DT).toFixed(1)} s, ` +
      `stories told ${toldBefore} → ${story.told}; she stayed in the den throughout (left it: ${leftDen})`,
  );
  const clockFrom = story.nextIn;
  child.run(2);
  const counted = clockFrom - story.nextIn;
  say(
    inDen() && library.storyPhase === 'idle' && Math.abs(counted - 2) <= 2 * CHILD_DT,
    `and the clock counts in the den: ${counted.toFixed(2)} s off it over 2 s (in the den: ${inDen()})`,
  );

  // Mid-story she gets up off her cushion and walks into the den: the story
  // goes on to its end, story time's over-the-shoulder camera lets go the
  // frame she stands, and the camera comes home to her in the den.
  {
    child.enter();
    child.step();
    untilQuiet(10);
    for (let i = 0; i < Math.round(30 / CHILD_DT) && !owl.atDesk; i += 1) child.step();
    const seat = LIBRARY_PLAYER_SEATS[0]!;
    const toldBefore2 = story.told;
    library.requestStoryTime();
    quietly(() => library.requestEnter(undefined, seat));
    camera.snapTo(child.player.position);
    let heldWhileSat = false;
    for (let i = 0; i < Math.round(120 / CHILD_DT) && library.storyPhase !== 'reading'; i += 1) {
      child.step();
    }
    for (let i = 0; i < Math.round(2 / CHILD_DT); i += 1) {
      child.step();
      heldWhileSat ||= storyClaimed && library.playerIsSeated;
    }
    const readingWhenUp = library.storyPhase === 'reading';
    library.standUp();
    if (!library.denOpen) library.openDenInstantly();
    child.stand(LIBRARY_DRAGON_STAND.x, LIBRARY_DRAGON_STAND.z + 1, 0);
    // It eases home after she stands (the director's own cancel ease), and
    // is gone within HOME_WITHIN_CANCEL — STORY CAMERA's own limit.
    let lastClaim = -1;
    for (let i = 0; i < Math.round((HOME_WITHIN_CANCEL + 1) / CHILD_DT); i += 1) {
      child.step();
      if (storyClaimed) lastClaim = i + 1;
    }
    const claimedFor = lastClaim * CHILD_DT;
    const home = Math.hypot(camera.focusPoint.x - child.player.position.x, camera.focusPoint.z - child.player.position.z);
    const shushesBefore = owl.shushes;
    const phases2: StoryPhase[] = [];
    let leftDen2 = false;
    for (let i = 0; i < Math.round(600 / CHILD_DT); i += 1) {
      child.step();
      leftDen2 ||= !inDen();
      if (phases2[phases2.length - 1] !== library.storyPhase) phases2.push(library.storyPhase);
      if (story.told > toldBefore2 && library.storyPhase === 'idle') break;
    }
    say(
      heldWhileSat && readingWhenUp && claimedFor <= HOME_WITHIN_CANCEL && home < 1.5,
      `sat on ${seat} at story time, story time's camera held the frame (${heldWhileSat}); she got up mid-reading (${readingWhenUp}) and walked into the den: ` +
        `the story camera let go ${Math.max(0, claimedFor).toFixed(2)} s after she stood (within STORY CAMERA's ${HOME_WITHIN_CANCEL.toFixed(2)} s), and the camera came home to her, its focus ${home.toFixed(2)} m from her feet (under 1.5)`,
    );
    say(
      story.told === toldBefore2 + 1 && !leftDen2 && owl.shushes === shushesBefore,
      `and the story went on to its end with her in the den: ${phases2.join(' → ')}, stories told ${toldBefore2} → ${story.told}; ` +
        `she stayed in the den (${!leftDen2}) and was shushed ${owl.shushes - shushesBefore} time(s)`,
    );
  }

  // No shush in the den. The owl back at her desk, her cooldown run out.
  for (let i = 0; i < Math.round(30 / CHILD_DT) && !owl.atDesk; i += 1) child.step();
  child.run(SHUSH_COOLDOWN_SECONDS + 0.5);
  untilQuiet(10);
  const player = child.player;
  const before = owl.shushes;
  let tookOff = false;
  child.input.pressVirtual('jump');
  for (let i = 0; i < 40; i += 1) {
    child.step();
    tookOff ||= player.isAirborne;
  }
  // A sprint round and round the open middle of the den — it is too small to
  // sprint across for long — clear of the nest, the dragon and the open leaf.
  const ring = { x: LIBRARY_DRAGON_STAND.x + 0.6, z: LIBRARY_DRAGON_STAND.z + 1.4, r: 1.4 };
  child.stand(ring.x + ring.r, ring.z, 180);
  let runFor = 0;
  let longestRun = 0;
  let sprintLeftDen = false;
  for (let i = 0; i < Math.round(3 / CHILD_DT); i += 1) {
    const at = child.room();
    const rx = at.x - ring.x;
    const rz = at.z - ring.z;
    const out = Math.hypot(rx, rz) || 1;
    // Round the ring (its tangent), pulled back onto it.
    const pull = (out - ring.r) * 2;
    child.step(child.towards(-rz / out - (rx / out) * pull, rx / out - (rz / out) * pull, true));
    sprintLeftDen ||= !inDen();
    runFor = player.isRunning ? runFor + CHILD_DT : 0;
    longestRun = Math.max(longestRun, runFor);
  }
  say(
    owl.atDesk && tookOff && !sprintLeftDen && owl.shushes === before,
    `no "Shhh!" in the den: with the owl at her desk (${owl.atDesk}), a jump (took off: ${tookOff}) and a sprint round the den ` +
      `(she stayed in it: ${!sprintLeftDen}) — ${owl.shushes - before} shush(es)`,
  );
  // Said on every run: the den is too small for a sprint to stay a run for
  // long, so it is the jump that this clause rests on (its CONTROL below).
  process.stderr.write(
    `  note: THE DEN AT STORY TIME: the longest run the den allowed was ${longestRun.toFixed(2)} s against the shush's ${SHUSH_RUN_SECONDS} s — ` +
      `${longestRun >= SHUSH_RUN_SECONDS ? 'long enough, so the sprint is asked too' : 'too short to shush anywhere, so only the jump is asked'}\n`,
  );
  // CONTROL: the same jump in the reading room shushes.
  child.run(SHUSH_COOLDOWN_SECONDS + 0.5);
  child.stand(0, 4, 270);
  child.step();
  const beforeRoom = owl.shushes;
  child.input.pressVirtual('jump');
  for (let i = 0; i < 40; i += 1) child.step();
  say(owl.shushes === beforeRoom + 1, `CONTROL: the same jump in the reading room at (0, 4) shushes her: ${owl.shushes - beforeRoom} shush(es), "${owl.lastSaid ?? ''}"`);
  // Left as found: a fresh visit, the shelf shut and the den hidden again.
  child.enter();
  child.run(0.5);
}

console.log("\nTHE OWL'S BOOK — she holds it open while she reads, at the page she is on, and the camera comes in to it now and then:");
for (const [label, wide, tall] of [['laptop', 16, 9], ['phone upright', 390, 844]] as const) {
  const aspectWas = camera.camera.aspect;
  camera.camera.aspect = wide / tall;
  camera.camera.updateProjectionMatrix();
  const lines: number[] = [];
  let disposed = 0;
  let asked: LibraryBook | null = null;
  library.attachBookReader({
    open: () => false,
    isOpen: () => false,
    owlBook: (book) => {
      asked = book;
      const root = new Group();
      const slab = new Mesh(new BoxGeometry(READER_PAGE_WIDTH * 2, READER_PAGE_HEIGHT, READER_BLOCK_THICKNESS));
      slab.position.set(0, READER_PAGE_HEIGHT / 2, READER_BLOCK_THICKNESS / 2);
      root.add(slab);
      const stand = { root, ready: true, update: (_dt: number, line: number) => void lines.push(line), dispose: () => { disposed += 1; root.removeFromParent(); } };
      return Promise.resolve(stand as unknown as OwlBook);
    },
  });
  child.enter();
  child.step();
  untilQuiet(10);
  for (let i = 0; i < Math.round(30 / CHILD_DT) && !owl.atDesk; i += 1) child.step();
  const seat = LIBRARY_PLAYER_SEATS[0]!;
  library.requestStoryTime();
  child.step();
  await Promise.resolve();
  quietly(() => library.requestEnter(undefined, seat));
  camera.snapTo(child.player.position);
  for (let i = 0; i < Math.round(120 / CHILD_DT) && library.storyPhase !== 'reading'; i += 1) child.step();
  const book = asked as LibraryBook | null;
  if (!book) throw new Error("THE OWL'S BOOK: no book was ever asked for");
  const faces = bookFaces(book);
  const corner = new Vector3();
  let wrongPage = 0;
  let lastReading = -1;
  let pagesRead = 0;
  let comings = 0;
  let wasClose = false;
  let closeFrames = 0;
  let furthest = 0;
  let across = 0;
  let missing = 0;
  let letGo = Number.NaN;
  for (let i = 0; i < Math.round(60 / CHILD_DT) && library.storyPhase === 'reading'; i += 1) {
    child.step();
    const held = library.storyBook;
    if (!held?.showing) {
      if (library.storyPhase === 'reading') missing += 1;
      continue;
    }
    const line = lines.at(-1)! - (mutating('owl-book-late') ? 1 : 0);
    // The book follows her within a frame: she goes on to her next line after it is asked.
    const reading = lastReading;
    lastReading = owl.scriptLine;
    if (reading >= 1 && reading <= book.pages.length) {
      pagesRead += 1;
      const first = spreadOfLine(book.pages.length, line) * 2;
      if (![faces[first], faces[first + 1]].some((face) => face?.kind === 'story' && face.page === reading - 1)) wrongPage += 1;
    }
    const close = held.close >= 1;
    if (close && !wasClose) comings += 1;
    wasClose = close;
    if (close) {
      closeFrames += 1;
      camera.camera.updateMatrixWorld(true);
      let left = Infinity;
      let right = -Infinity;
      for (const x of [-READER_PAGE_WIDTH, READER_PAGE_WIDTH]) {
        for (const y of [0, READER_PAGE_HEIGHT]) {
          held.drawn.localToWorld(corner.set(x, y, READER_BLOCK_THICKNESS)).project(camera.camera);
          furthest = Math.max(furthest, Math.abs(corner.x), Math.abs(corner.y));
          left = Math.min(left, corner.x);
          right = Math.max(right, corner.x);
        }
      }
      across = (right - left) / 2;
      // The second time in, she gets up in the middle of it.
      if (comings === 2 && Number.isNaN(letGo)) {
        library.standUp();
        for (let n = 1; n <= Math.round((HOME_WITHIN_CANCEL + 1) / CHILD_DT); n += 1) {
          child.step();
          if (storyClaimed) letGo = n * CHILD_DT;
        }
      }
    }
  }
  for (let i = 0; i < Math.round(60 / CHILD_DT) && library.storyPhase !== 'idle'; i += 1) child.step();
  say(missing === 0 && pagesRead > 0 && wrongPage === 0, `${label}: her book ('${book.id}') is open in her hands all the reading (${missing} frames without it), at the page she is on (${wrongPage} of ${pagesRead} frames at another)`);
  say(comings === 2 && furthest < 1 && across >= 0.35, `${label}: the camera came in to the pages ${comings} times (2 looked for), ${(closeFrames * CHILD_DT).toFixed(1)} s in all, every corner of them on screen (the furthest at ${furthest.toFixed(2)} of the way to its edge), ${(across * 100).toFixed(0)}% of its width (35% at least)`);
  say(letGo <= HOME_WITHIN_CANCEL, `${label}: she got up with the camera at the pages, and it let go of her ${letGo.toFixed(2)} s after (within ${HOME_WITHIN_CANCEL.toFixed(2)} s)`);
  say(disposed === 1 && library.storyBook === null, `${label}: and the book is put away at the end (${disposed} thrown away, in her hands: ${library.storyBook !== null})`);
  camera.camera.aspect = aspectWas;
  camera.camera.updateProjectionMatrix();
}
child.enter();
child.run(0.5);

console.log('\nHOUSEKEEPING:');
{
  say(spaceAt(OX, OZ) === SPACE_LIBRARY, `spaceAt the room's origin is '${spaceAt(OX, OZ)}'`);
  say(scene.children.includes(library.roomRoot), 'the room root is in the scene');
  let parent = library.parkRoot.parent;
  while (parent && parent.parent && parent.parent !== scene) parent = parent.parent;
  say(library.parkRoot.parent?.name === 'anchor:library' && Boolean(parent), `the building stands in its park plot (${library.parkRoot.parent?.name ?? 'nowhere'})`);
  say(library.bookCount >= 300, `${library.bookCount} decorative books on the shelves`);
  say(library.stacks.length === LIBRARY_BOOKCASES.filter((spec) => spec.kind === 'stack').length, `${library.stacks.length} stacks, each able to fade`);
  say(library.screenLabels.includes(library.nameLabel), `the building names itself over its door ('${library.nameLabel.identity.id}')`);
  say(
    library.screenLabels.includes(library.owl.bubble) && library.owl.bubble.identity.item === OWL_ZONE_ID && library.owl.bubble.identity.kind === 'actionFeedback',
    `the owl's bubble is among the room's labels, as '${library.owl.bubble.identity.kind}' for item '${library.owl.bubble.identity.item}' (so it is drawn over her chip, never under it)`,
  );
  const owlSolid = owlCollider();
  note(
    `the librarian's spot is a solid, not a keep-out: 'the owl' at (${owlSolid?.x.toFixed(2) ?? '?'}, ${owlSolid?.z.toFixed(2) ?? '?'}), ` +
      `a capsule of r ${owlSolid?.radius.toFixed(3) ?? '?'} with its top at ${owlSolid?.top.toFixed(3) ?? '?'} m — a jump off the desk's top (${libraryDeskSize().top.toFixed(2)} m) can land on her head`,
  );
  say(
    library.denRoot.parent === library.roomRoot && !library.denRoot.visible,
    `the secret den is built in the reading room ('${library.denRoot.parent?.name ?? 'nowhere'}'), so it leaves the park's drawn reach with it, and is hidden while the shelf is shut`,
  );
  note(`the secret den: ${library.denWalls.length} wall solids and a lintel solid (built: ${library.lintel.collider !== null}), each made from its drawing`);
  note(
    `seed's library at (${library.frame.x.toFixed(1)}, ${library.frame.z.toFixed(1)}), ${library.solids.length} room solids (${library.solids.filter((solid) => isMover(solid.solid)).length} moving), ` +
      `${library.footprints.length} footprints held clear of the stand spots, ${library.roomWalls.length} room walls; the building one drawn solid (built: ${library.exteriorSolid.collider !== null}) ` +
      `and its skirt (built: ${library.skirtSolid.collider !== null}); unbuildable solids anywhere: ${physics.unbuildable.length}`,
  );
  note('the reading room is seed-independent, so one seed measures it; the exterior is walked on every seed by aChildWalksUpTheLibraryStepsAndIn');
}

if (MUTATE !== '' && !mutationArmed) {
  say(false, `LIBRARY_CHECK_MUTATE=${MUTATE} was asked for, but no clause in this build arms it — this run ASSERTS NOTHING about it`);
}
console.log(bad === 0 ? '\nAll clauses passed.' : `\n${bad} clause(s) FAILED.`);
process.exit(bad === 0 ? 0 : 1);
