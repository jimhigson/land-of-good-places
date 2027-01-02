import { Group, Vector3, type MeshToonMaterial, type Object3D } from 'three';
import { DOOR_FRAMES_GLB, type PlacedDoorFrame } from '../../art/models/doorFrames';
import type { Physics, Solid } from '../../physics/Physics';
import { groundUnder } from '../building/ground';
import type { InteriorControls } from '../building/Building';
import { Occupancy, type Visitor, type VisitorHost } from '../occupancy';
import type { SpaceChangeKind, SpaceTransitionControls } from '../SpaceManager';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import { SPACE_LIBRARY, spaceAt } from '../spaces';
import { pressAction, takenChip, type InteractZone } from '../interact';
import { PerPlayer, type Actor, type ParkPlayers } from '../players';
import { livePicture, type IconThing } from '../../ui/thingIcon';
import { highlightObject } from '../highlight';
import type { PlacedEntry } from '../parkLayout';
import { standInPlot, type AnchorPlots } from '../AnchorPlots';
import { segmentAlongGround } from '../geo/segmentAlongGround';
import { terrainHeight } from '../terrain';
import type { Player, RideHolder } from '../../entities/Player';
import type { CharacterModel } from '../../entities/CharacterModel';
import type { NpcCharacter, ResidentSpec } from '../../entities/npc';
import type { FrameContext, GameSystem } from '../../core/types';
import type { IsoCamera } from '../../core/IsoCamera';
import { BUILDING_STEP_UP, NPC_RADIUS, PARADE_MEMBER_RADIUS, PLAYER_RADIUS } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import type { ManagedLabel } from '../../ui/LabelManager';
import { NameLabel } from '../../ui/NameLabel';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { lineSeconds } from '../../ui/speechTiming';
import { ANCHORS_BY_ID } from '../anchors';
import { createLibraryExterior, createLibraryRamp, createLibrarySkirt, dressedReach, libraryCushionSize, type LibraryExterior } from '../../art/models/libraryAssets';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { kitBounds } from '../../art/models/libraryKit';
import type { LibraryLighting } from './lighting';
import type { LibraryDenShell } from './roomShell';
import type { LibraryFootprint, LibrarySolid, LibraryStandable } from './props';
import type { FurnishedShelfBook, StackFader } from './furnish';
import type { LibraryRoomContent, PlayerSeat } from './room';
import { LIBRARY_ROOM } from '../interiors';
import { allOf } from '../LazyPart';
import { LIBRARY_CHIPS } from './libraryLines';
import { shelfBookZoneId } from './shelfBooks';
import type { LibraryOwl, OwlBystander } from './LibraryOwl';
import { CAT_ZONE_ID, DRAGON_STAND_RADIUS, DRAGON_ZONE_ID, DRAGONS_BOOK_ZONE_ID, OWL_ZONE_ID } from './roomIds';
import { DRAGONS_BOOK } from './longBooks';
import { hasLibraryCard, LIBRARY_CARD } from './libraryCard';
import { DISPLAY_BOOK_HEIGHT } from '../../art/models/displayBookPlan';
import { gameStore } from '../../state';
import { isBookRead } from './readBooks';
import { libraryResidents, type LibraryResident } from './LibraryKids';
import { StoryBook } from './storyBook';
import type { LibraryBook } from './books';
import type { OwlBook } from './reader/owlBook';
import type { BulbPicture } from '../BulbLight';
import { STORY_LISTENER_SECRET_ID, StoryTime, type StoryListenerView, type StoryPhase } from './storyTime';
import { discoverSecret } from '../../state/secrets';
import type { LibraryKidDriver } from './libraryKidDriver';
import type { SecretLeaf } from './secretShelf';
import type { LibraryDen } from './LibraryDen';
import type { LibraryCat } from './LibraryCat';
import {
  libraryDenDoorway,
  libraryEntryBand,
  libraryExitBand,
  LibraryFrame,
  LIBRARY_SECRET_BOOK_ZONE,
  LIBRARY_SHELL_SOLIDS,
  type LibraryShellSolids,
} from './shell';
import {
  libraryDenContains,
  libraryOlderContains,
  LIBRARY_ARRIVAL,
  LIBRARY_BOUNDING_RADIUS,
  LIBRARY_CAT_PILE,
  LIBRARY_CAT_STAND,
  LIBRARY_DEN_DOORWAY_STAND,
  LIBRARY_DESK_STAND,
  LIBRARY_DRAGON_NEST,
  LIBRARY_DRAGON_STAND,
  LIBRARY_DRAGONS_BOOK,
  LIBRARY_DRAGONS_BOOK_STAND,
  LIBRARY_EXTERIOR_PLAN,
  LIBRARY_FLOOR_Y,
  LIBRARY_LIBRARIAN_SPOT,
  LIBRARY_ORIGIN_X,
  LIBRARY_ORIGIN_Z,
  LIBRARY_RAMP_FOOT_Z,
  LIBRARY_RAMP_HALF_WIDTH,
  LIBRARY_SECRET_STAND,
  libraryStandSpots,
  type LibraryExteriorPlan,
  type LibraryKidPlan,
  type LibraryPlayerSeat,
  type LocalPoint,
} from './layout';
import type { OpenAreaPoint } from '../dismount';
import type { WayOut } from '../wayOut';

/**
 * **The Library** (#714, part 2: #716) — Jim, 13 October 2026: *"a library,
 * including many readable books, a librarian, and many other cute features and
 * a dimly lit atmosphere. Just one floor with shelves of many books."*
 *
 * ## Two places, one door
 *
 * The exterior — a classic pillared library in toy proportions: two full-width
 * steps, six fat columns, an entablature and a pediment with a book carved in
 * it — stands on the park's `library` plot, turned to face the camera. Its
 * arched door is the one way in: walking through it (a swept `PortalBand`,
 * `bandCrossed` against `Player.previousPosition`, so a long frame cannot skip
 * it) changes space through `SpaceManager` into the reading room, a disjoint
 * flat space at (-600, -600) — a hotel room in shape, open-topped for the
 * camera, 36 x 26 m behind a facade half its width. Walking out of the room's
 * doorway puts her back on the plot's doormat. `Hotel.ts` and
 * `ReptileHouse.ts` are the precedent for every one of those moves.
 *
 * ## What is solid
 *
 * Everything drawn, as it is drawn (#891): outside, the building itself is
 * one solid ({@link Library.exteriorSolid}) — she walks up its drawn steps,
 * bumps its walls and columns, steps into the door's recess and back out, and
 * stands on its roof. Inside, every bookcase, the desk, every chair, lamp and
 * table is its drawing made solid through {@link LibraryProps}, which refuses
 * a placement on any spot `libraryKeepOuts` says she must stand on. `scripts/check-library.mts` floods the
 * floor from the arrival (with a control first), marches at the facade from
 * forty-eight bearings, lands a jump on every top she can stand on, and walks
 * the door both ways.
 *
 * ## Its name
 *
 * "The Library" floats over the door as a name pill (`NameLabel`, the label
 * system's `name` kind), read from the plot's own sign title — the one owner
 * of what the building is called. A pill rather than painted letters: the
 * frieze is half a metre of stone, so a painted word there is under the TEXT
 * RULE's minimum on screen at the park camera, and the 28 July family ruling
 * keeps words off in-world boards (`core/textures.ts`); the pill is screen
 * constant, so it is never too small to read.
 *
 * ## What the rest of the Library adds (#714 parts 4-5)
 *
 * The readable books stand in `LIBRARY_READABLE_SLOTS` (#718, `shelfBooks.ts`:
 * the twelve picture books, then the big readers' shelf, whose slots wait as
 * gaps until their chapter books land), her two story cushions offer a seat,
 * and the owl librarian stands behind her desk at `LIBRARY_LIBRARIAN_SPOT`
 * ({@link owl}, `LibraryOwl.ts`: solid, alive, the card, the recommendation,
 * the shush), and story time (#718, `storyTime.ts`) gathers her and the
 * children on the cushions while the owl reads. Every one of their stand
 * spots is a keep-out.
 *
 * ## The library cat (#719)
 *
 * By the desk, in its lamp's pool, a ginger cat sleeps on a pile of five fat
 * books ({@link cat}, `LibraryCat.ts`). **Pet the cat!** from in front of her
 * and she lifts her head, twitches her ears, smiles, sends up hearts and
 * purrs.
 *
 * ## The secret den (#719)
 *
 * A walled pocket of the reading room behind its west wall — no space of its
 * own (plan Decision 20). The west wall has a doorway the secret shelf's
 * width, a lintel over it from the shelf's top to the wall's, and beyond it
 * the den the 3D Artist modelled (`libraryDen.glb`): its floor, three walls
 * lined with book niches, stars, a moon and two glowing lanterns
 * ({@link denRoot}, `shell.ts`'s `buildLibraryDenShell`, which holds the drawn
 * den to the layout as it loads and makes it solid). The shelf is {@link secretShelf}, a leaf on a
 * hinge (`secretShelf.ts`): shut, it fills the doorway and the den is the one
 * sealed pocket the room has, hidden; **Pull the book!** on the gold book
 * swings it slowly away into the den, and it lies open along the den's south
 * wall until she leaves the library. Found in the den with it shut — a jet
 * pack over the wall, a hand-typed link — a guard opens it at once (plan
 * Decision 24): never sealed in, never swept through. `layout.ts`'s
 * `libraryDenContains` is the one owner of "she is in the den"; the west wall
 * and the open leaf fade while she is there.
 *
 * In the den's far corner a mint baby dragon sits on a nest of books
 * ({@link den}, `LibraryDen.ts`): it breathes, blinks, flicks its tail, turns
 * its head to watch her and puffs a warm glow. Meeting it gives her the
 * **Dragon friend** card; **Say hi!** makes it puff again.
 *
 * The cat's purr and the dragon's words share one bubble,
 * {@link creatureBubble} — the answer to the chip just pressed, so it is
 * `actionFeedback` for that chip's zone.
 */
export interface LibraryDeps {
  /** The park's plot for the building. */
  readonly plot: PlacedEntry;
  /** The park's reserved plots: the exterior stands in `anchor:library`, leant to the sphere. */
  readonly anchorPlots: AnchorPlots;
  /** For the stacks' sightline fade. */
  readonly camera: IsoCamera;
}

/**
 * **What opens a library book** (#718): `Game`'s one opener, the same object
 * the Cute-o-dex's bookmarks press (`CuteODex.setBookReader`, whose
 * `DexBookReader` is this shape), so a book taken off the shelf and a book
 * reopened from its bookmark open the one way.
 */
export interface LibraryBookOpener {
  /** Opens a book at its title page; false for an id that is not a book. */
  open(bookId: string): boolean;
  isOpen(): boolean;
  /** `book` for the owl to hold open at story time, as soon as its chunk is in ({@link StoryBook}). */
  owlBook?(book: LibraryBook): Promise<OwlBook>;
}

/**
 * **The reading room, furnished, as the building holds it** — what `room.ts`
 * built, and what the building built on it: story time and the room's zones.
 */
interface FurnishedRoom extends LibraryRoomContent {
  readonly storyTime: StoryTime;
  /** The open book she reads it from (`storyBook.ts`). */
  readonly storyBook: StoryBook;
  /** The owl's Talk zone, built once: offered only while she is at her desk (`Selection` caches her box there). */
  readonly owlZone: InteractZone;
  /** One "Read it!" zone per readable book, built once: the books never move. */
  readonly bookZones: readonly InteractZone[];
  /** The one Pull zone, built once: the gold book's shut position never moves. */
  readonly pullZone: InteractZone;
  /** The two creature zones, built once: neither creature walks. */
  readonly catZone: InteractZone;
  readonly dragonZone: InteractZone;
  readonly dragonsBookZone: InteractZone;
}

/**
 * **The owl's speech bubble** — made at boot and handed to the owl when the
 * reading room is furnished (`room.ts`), so `World` can give the label
 * manager every label up front, before the room's chunk is here.
 *
 * Drawn over the room's furniture, never cut by it (`overScenery`; LABELS.md,
 * "Drawn over the scenery"): she reads from the story chair, backed onto the
 * bookcase wall, and a depth-tested bubble there lost its right side behind the
 * cases — "A day in the pa…" (headless Chrome, 23 Oct; STORY measures it). The
 * label manager still decides whether it is drawn; this only stops scenery
 * cutting a granted one.
 */
function createOwlBubble(): SpeechBubble {
  return new SpeechBubble({ id: 'library-owl-says', item: OWL_ZONE_ID, kind: 'actionFeedback' }, PALETTE.markerLilac, { overScenery: true });
}

/** How near the building she must be for the reading room's chunk to be fetched ahead of the door, in metres. */
const LIBRARY_PREFETCH_RADIUS = 18;

/** What she is told when the reading room could not be fetched — the room is fine, it just is not here yet. */
const DOOR_REFUSED_LINE = 'The books are still waking up — try again in a moment!';
/** Where that line hangs: over the doormat, at this height in metres over the ground there — over her head. */
const LIBRARY_DOOR_LINE_HEIGHT = 2.6;
/** How far past the door band she must step before a refused door will try again, in metres. */
const DOOR_STEP_AWAY = 1.5;

/** The exterior's tap zone's id — and its band's own zone. */
const ENTRANCE_ZONE = 'library-entrance';
/**
 * How far over the floor a child's clearance column stands (#891): over the
 * drawn floor's own few centimetres, under any kerb — `scripts/lib/bodyProbe.mts`'s
 * `FEET_LIFT`, the figure every room check asks the same question at.
 */
const KID_FEET_LIFT = 0.1;

/** How translucent a stack goes while it hides her: never gone, just out of the way. */
const STACK_FADED_ALPHA = 0.28;

/**
 * How close (XZ metres) a tap must land to a readable book to count as that
 * book: a book's width and a finger's slack. `check:tap-spacing` measures how
 * near any two picks come.
 */
const SHELF_BOOK_PICK_RADIUS = 0.7;
/** Her chip hangs this far over a book's top, metres: a cover slants up the screen, and its far corner must show too. */
const BOOK_CHIP_CLEAR = 0.6;

/**
 * How close (XZ metres) a tap must land to the owl to count as her (#718):
 * her own plan reach is about 0.65 m, and a finger aiming at a round owl
 * lands on her rather than beside her. `check:tap-spacing` measures how near
 * any other pick comes.
 */
const OWL_PICK_RADIUS = 1.2;

/**
 * A story cushion's Sit zone (#718): a tap within this of the cushion's
 * middle lands on it (the drawn cushion is 0.45 m round), and standing within
 * {@link SIT_STAND_RADIUS} of it — on it, or a stride off it — offers the chip.
 */
const SIT_PICK_RADIUS = 0.8;
const SIT_STAND_RADIUS = 1.6;

/**
 * The secret shelf's Pull zone (#719): standing within this of its stand, in
 * front of the case, offers **Pull the book!** — a stride either way along the
 * wall, so a child who stops short of the exact spot is still offered it.
 */
const PULL_STAND_RADIUS = 2;

/** The library cat's zone (#719, its id `LibraryCat.ts`'s): its pick (the curled cat is 0.6 m across) and its reach from her stand. */
const CAT_PICK_RADIUS = 0.8;
const CAT_STAND_RADIUS = 1.6;

/** The baby dragon's zone (#719, its id and its reach `LibraryDen.ts`'s): its pick (the dragon on its nest is a metre and more across). */
const DRAGON_PICK_RADIUS = 1.0;
/** The long book's: the book on its stand is most of a metre across. */
const DRAGONS_BOOK_PICK_RADIUS = 0.8;

/**
 * **One of the library's three children, met again in the crowd** (#718):
 * her plan (`LIBRARY_KID_PLANS`), the driver the Library handed in, the body
 * `NpcSystem` built round it, and the model she is drawn with — for story
 * time (plan Step 9), which sits her and stands her up, and for the checks.
 */
export interface LibraryKid {
  readonly plan: LibraryKidPlan;
  readonly driver: LibraryKidDriver;
  readonly body: NpcCharacter;
  readonly model: CharacterModel;
}


/**
 * **The library's chips are pictures of what they are about** (`ui/thingIcon.ts`):
 * the owl, the cat and the dragon as they stand in the room, the gold book on
 * the secret shelf, the card she is given, each book in its own cover.
 */
const FACE_ON = { yaw: 0.35, pitch: 0.12 } as const;
const LIBRARY_CARD_THING: IconThing = { kind: 'card', id: LIBRARY_CARD.id };

/** The reading room, and the frames round its doorways. */
const ROOM_PARTS = allOf(LIBRARY_ROOM, DOOR_FRAMES_GLB);

export class Library implements GameSystem, VisitorHost {
  readonly name = 'library';
  /** Its doors open for every child, each on her own ({@link Occupancy}). */
  readonly servesVisitors = true;
  /** The reading room, at its own origin, hidden unless she is inside. */
  readonly roomRoot = new Group();
  /**
   * **The library's children's models** (#718, `LibraryKids.ts`) — a root of
   * its own at an **identity transform**, because an `NpcCharacter` writes
   * world positions straight onto its model's root and the room's root stands
   * at (−600, −600). In the scene beside {@link roomRoot} (World adds it),
   * shown and hidden with the room ({@link showRoom}), and excluded from the
   * park's drawn reach with it (`test/procgen/parkFacts.ts`), or every seed
   * would measure three children 850 m from the park's middle.
   */
  readonly kidsRoot = new Group();
  /** The building in the park, inside `anchor:library`. */
  readonly parkRoot = new Group();
  /** The building's frame and the plan measured off its model — for the checks. */
  readonly frame: LibraryFrame;
  readonly plan: LibraryExteriorPlan;
  /** Plain data the park's invariant reads (`shell.ts`'s {@link LibraryShellSolids}): the exterior's solid is {@link exteriorSolid}. */
  readonly shellSolids: LibraryShellSolids = LIBRARY_SHELL_SOLIDS;
  /**
   * **The building, solid as drawn** (#891): one mesh solid of the whole
   * exterior — plinth, steps, walls, columns, the door in its recess,
   * entablature, pediment and roof — leant to the sphere with the plot. A
   * check takes it out to watch its facade clauses go red.
   */
  readonly exteriorSolid: Solid;
  /** The plinth's skirt under it, solid as drawn. */
  readonly skirtSolid: Solid;
  /** How deep the plinth's skirt runs under its base, to meet the lowest ground round it. */
  readonly skirtDepth: number;
  /**
   * **The ramp up the middle of the steps to the door** (Jim, 20 Dec 2026),
   * solid as drawn: she rolls (or walks) up it from the path onto the plinth.
   * Its own solid, `'library ramp'`, laid on the door's paving.
   */
  readonly rampSolid: Solid;
  /** "The Library", over the door. */
  readonly nameLabel: NameLabel;
  /**
   * **The secret den** (#719): the Artist's den — its floor, three walls
   * lined with book niches, stars, a moon and two lanterns — in the reading
   * room's frame, a child of {@link roomRoot}, so it shows and hides with the
   * room and stays out of the park's drawn reach with it. Hidden while the
   * secret shelf is shut, so nothing of the den shows over the west wall.
   */
  readonly denRoot = new Group();
  /**
   * **What the creatures say** — the dragon's hello and its answers, the
   * cat's purr — one bubble, in the reading room's frame. `actionFeedback`
   * whose item is the zone just answered (`library-dragon`, `library-cat`),
   * so it outranks that zone's own chip while it is up.
   */
  // Drawn over the scenery (LABELS.md, "Drawn over the scenery"): the dragon
  // talks from the den's corner behind the faded west wall and the lintel,
  // and depth-tested its bubble was cut by them — its ends sliced off at
  // 390x844, and half of it hidden by the wall once she stepped back out
  // (headless Chrome on the PR preview, 11 Nov 2026).
  readonly creatureBubble = new SpeechBubble({ id: 'library-creature-says', item: '', kind: 'actionFeedback' }, PALETTE.markerLemon, { overScenery: true });
  /**
   * The owl's bubble, made here at boot rather than with the owl, so `World`
   * gives every label to the label manager up front, before the reading room's
   * chunk is here ({@link createOwlBubble}); handed to the owl on furnishing.
   */
  private readonly owlBubble = createOwlBubble();
  /** How long the creature's line stays up (`lineSeconds`, the one rule every speaker holds a line by). */
  private creatureLineFor = 0;
  /** The last line the creature bubble was asked to say — kept after the bubble goes, for the checks. */
  private lastCreatureSaid: string | null = null;
  /**
   * **The reading room, furnished** — its shell, the den, the furniture and
   * books, the owl, the secret shelf, the dragon, the cat, the lights, and the
   * zones and story time built on them — or `null` until she first goes in: it
   * is a lazy chunk (`world/interiors.ts`'s `LIBRARY_ROOM`, `room.ts`). Built
   * in the constructor when the chunk is already here (Node's checks, and a
   * boot that restores or deep-links into the room), otherwise behind the
   * door's iris ({@link changeToRoom}).
   */
  private room: FurnishedRoom | null = null;
  /** Where a save restored her in the room, room-local, when the room was not here to restore her into ({@link adoptRestoredPlayer}). */
  private restoreInto: { readonly x: number; readonly z: number; readonly facing: number } | null = null;
  /** A story asked for (`/library?story=now`) before the room was furnished: begun once it is. */
  private storyWanted = false;
  /** How far the building is moved along its up from the ground at its centre (`libraryBaseSink`). */
  readonly baseSink: number;
  /** The cushion she is sitting on, or null when she is not. */
  private seatedOn: LibraryPlayerSeat | null = null;
  /**
   * Whoever sits on a story cushion is held by this (`Player.beginRide` takes
   * a `RideHolder`), and let go by getting up — `Player.letGo`'s way off,
   * which is `check:exits`'. **A seat, not a ride** (Jim, 19 Oct 2026: her pets
   * ride along only on a ride): her line stays out at her heels, as at the
   * hotel's breakfast chairs and the castle's banquet.
   */
  private readonly cushionHolder: RideHolder = { holding: 'a story cushion', letGo: () => this.standUp(), companion: 'not a ride' };
  /** The children as built (`libraryResidents`): their specs go to `NpcSystem`, their drivers come back through it. */
  private readonly kids: readonly LibraryResident[];
  /** The children met again in the crowd ({@link attachNpcs}); empty until World introduces them. */
  private kidsAttached: readonly LibraryKid[] = [];

  private readonly physics: Physics;
  private readonly controls: InteriorControls;
  private readonly deps: LibraryDeps;
  /** Every child in the park, player one first: who is in the reading room or its den, and each one's own door. */
  private readonly occupancy = new Occupancy();
  /** The drawn building. */
  readonly exterior: LibraryExterior;
  /** Her line of pets out of the backpack ({@link attachParade}) — the owl keeps clear of them as she does of her. */
  private parade: { standing(): Iterable<Readonly<Vector3>> } | null = null;
  /** The one record {@link owlBystanders} writes and hands out, again and again: the owl reads each at once. */
  private readonly bystander: OwlBystander = { what: '', x: 0, y: 0, z: 0, radius: 0, height: 0 };
  private readonly from = new Vector3();
  private readonly cameraLocal = new Vector3();
  /** What story time asks about her, kept here and written in place — no allocation a frame. */
  private readonly listenerView = { seated: false, feet: { x: 0, y: 0, z: 0 } };
  /** What a Read chip opens a book with ({@link attachBookReader}); null until `Game` attaches it, and headless. */
  private bookOpener: LibraryBookOpener | null = null;

  constructor(physics: Physics, controls: InteriorControls, deps: LibraryDeps) {
    this.physics = physics;
    this.controls = controls;
    this.deps = deps;

    // ------------------------------------------------------ the reading room
    this.roomRoot.name = 'the-library-inside';
    this.roomRoot.position.set(LIBRARY_ORIGIN_X, LIBRARY_FLOOR_Y, LIBRARY_ORIGIN_Z);
    this.roomRoot.visible = false;
    this.denRoot.name = 'the-library-den';
    this.denRoot.visible = false;
    this.roomRoot.add(this.denRoot);
    this.roomRoot.add(this.creatureBubble.sprite);
    // The room itself, now, if its chunk is already here — in the order it was
    // always built, before the outside; otherwise on the way in.
    this.furnishIfLoaded();
    // The library's children (#718): built here, run by `NpcSystem` (World
    // hands it {@link residents}), and met again in {@link attachNpcs}.
    this.kidsRoot.name = 'the-library-children';
    this.kidsRoot.visible = false;
    // Each child plans her way round a player standing still in her way
    // against the real world: a column her size stood on the floor, clear of
    // every solid (people are not in the way — she is planning round one).
    this.kids = libraryResidents(this.kidsRoot, (x, z, radius) =>
      physics.standsClear({ radius, height: Math.max(KID_HEIGHT, 2 * radius) }, x, LIBRARY_FLOOR_Y + KID_FEET_LIFT, z, { people: false }),
    );

    // ------------------------------------------------------- the building
    const plot = deps.plot;
    const yaw = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);
    this.exterior = createLibraryExterior();
    this.plan = LIBRARY_EXTERIOR_PLAN;
    this.assertDressedInsideThePlot();
    // **Set down to meet the ground at the foot of its steps.** The building
    // stands square to the local up at its centre, and the planet falls away
    // from that on every side — 0.11 m at the step's front on a flat seed,
    // more or less where the ground's waves rise and fall across it. Stood on
    // its centre, the bottom riser could be the drawn 0.18 plus all of that.
    // So the building is lowered (or raised) until the ground where the path
    // arrives — the middle of the step's front — is level with its base, and
    // no further than keeps every other riser along the front inside the step
    // a child can take (`libraryBaseSink`). `aChildWalksUpTheLibraryStepsAndIn`
    // walks up it on every seed. The plinth's skirt runs a metre into the
    // ground, so nothing shows a gap.
    const centreGround = terrainHeight(plot.x, plot.z);
    const sink = libraryBaseSink(new LibraryFrame(plot.x, plot.z, yaw, centreGround), this.plan);
    this.baseSink = sink;
    this.frame = new LibraryFrame(plot.x, plot.z, yaw, centreGround + sink);
    const group = deps.anchorPlots.getGroup('library');
    this.parkRoot.name = 'the-library-outside';
    this.parkRoot.add(this.exterior.root);
    // The skirt runs down to the lowest ground round the plinth, and a little
    // past it, so a gap never opens under a corner the planet falls away from.
    this.skirtDepth = librarySkirtDepth(this.frame, this.plan);
    const skirt = createLibrarySkirt(this.skirtDepth);
    this.parkRoot.add(skirt);
    // The ramp up the middle of the steps (`layout.ts`'s LIBRARY_RAMP_*): from
    // the path a child's radius short of the doormat, one slope up to the
    // plinth's height 5 cm past the second riser — so its top end lies hidden
    // under the top tread rather than sharing a face with the riser — and its
    // sides run down to the ground as the skirt's do.
    const rampTopZ = this.plan.stepBackZ - 0.05;
    const ramp = createLibraryRamp({
      halfWidth: LIBRARY_RAMP_HALF_WIDTH,
      footZ: LIBRARY_RAMP_FOOT_Z,
      topZ: rampTopZ,
      top: this.plan.plinthTop,
      depth: Math.max(this.skirtDepth, libraryGroundDepthUnder(this.frame, LIBRARY_RAMP_HALF_WIDTH, rampTopZ, LIBRARY_RAMP_FOOT_Z)),
    });
    this.parkRoot.add(ramp);
    // The plot's own origin is the ground under the building, leant to the
    // local up; `standInPlot` carries the world transform back through it, so
    // the plinth stands on the sphere (the hotel's 13 Sep "floating" fix).
    // Big enough for Jim's 13 cm rule (`geo/warp.ts`): its long faces cut so
    // the warp has vertices to bend, then stood last, once assembled — standing
    // it warps it onto the planet.
    segmentAlongGround(this.parkRoot);
    standInPlot(group, this.parkRoot, plot.x, plot.z, sink, yaw);
    group.add(this.parkRoot);
    deps.anchorPlots.setPlaceholderVisible('library', false);
    // Solid as drawn (#891): the whole building — plinth, steps, walls,
    // columns, the door in its recess, entablature, pediment and roof — and
    // the skirt under it, as they are drawn, leant to the sphere with the plot.
    // She walks up the drawn steps (each riser inside her step), bumps the
    // drawn walls and columns, and stands on the drawn roof.
    this.exteriorSolid = physics.solid(this.exterior.root, 'mesh', 'library');
    this.skirtSolid = physics.solid(skirt, 'mesh', 'library skirt');
    this.rampSolid = physics.solid(ramp, 'mesh', 'library ramp');

    // "The Library", over the middle of the entablature, just proud of it.
    const entablature = kitBounds(['shell-entablature']);
    this.nameLabel = new NameLabel({ id: 'library-name', item: ENTRANCE_ZONE, kind: 'name' }, ANCHORS_BY_ID.library.signTitle, ANCHORS_BY_ID.library.accent);
    this.nameLabel.place = true;
    this.nameLabel.sprite.position.set(0, (entablature.minY + entablature.maxY) / 2, entablature.maxZ + 0.1);
    this.parkRoot.add(this.nameLabel.sprite);
  }

  // --------------------------------------------------------- the room, lazily

  /** True once the reading room has been furnished (`room.ts`). */
  get furnished(): boolean {
    return this.room !== null;
  }

  /**
   * Fetches the reading room and furnishes it, if nobody has. The door does
   * this behind its iris; anything else that wants the room furnished (a check
   * driving a served build) can ask for it directly.
   */
  furnish(): Promise<void> {
    if (this.room) return Promise.resolve();
    return ROOM_PARTS.load().then(() => this.furnishIfLoaded());
  }

  /** The furnished room, or a throw: for whatever only ever runs with her inside, or a check. */
  private get furnishedRoom(): FurnishedRoom {
    const room = this.room;
    if (!room) throw new Error('Library: the reading room is not furnished yet — its chunk is fetched on the way in (world/interiors.ts\'s LIBRARY_ROOM)');
    return room;
  }

  /** Furnishes the reading room if its chunk is here and nobody has yet, and builds its zones and story time on it. */
  private furnishIfLoaded(): void {
    const parts = ROOM_PARTS.loaded;
    if (this.room || !parts) return;
    const [module, frames] = parts;
    const content = this.physics.ownedBy('library', () =>
      module.furnishLibraryRoom({
        roomRoot: this.roomRoot,
        denRoot: this.denRoot,
        physics: this.physics,
        controls: this.controls,
        owlBubble: this.owlBubble,
        owlBystanders: () => this.owlBystanders(),
        sayCreature: (item, line, at) => this.sayCreature(item, line, at),
      }, frames),
    );
    const storyTime = new StoryTime(content.owl, () => this.kidsAttached, () => this.listener());
    storyTime.others = () => this.cardForOtherListeners();
    if (this.storyWanted) storyTime.requestStoryTime();
    this.storyWanted = false;
    this.room = {
      ...content,
      storyTime,
      storyBook: new StoryBook(this.roomRoot, content.owl, this.physics),
      owlZone: this.buildOwlZone(content),
      bookZones: content.shelfBooks.map((placed) => this.shelfBookZone(content, placed)),
      pullZone: this.secretBookZone(content),
      catZone: this.buildCatZone(content),
      dragonZone: this.buildDragonZone(content),
      dragonsBookZone: this.buildDragonsBookZone(content),
    };
  }

  /** Into the reading room, fetching and furnishing it behind the iris first if it is not here yet. */
  private changeToRoom(visitor: Visitor, midpoint: (room: FurnishedRoom) => void, kind: SpaceChangeKind = 'iris'): void {
    visitor.spaces.changeToFurnished(
      () => this.room !== null,
      () => this.furnish(),
      () => midpoint(this.furnishedRoom),
      () => this.refuseDoor(visitor),
      kind,
    );
  }

  /**
   * The room could not be fetched (offline before it was ever cached, or a
   * dropped connection): she is still outside, so say why over the door, and
   * keep the door from firing again under her until she has stepped away from
   * it ({@link checkDoorways}) — a door re-fired every cooldown is a screen
   * flashing on a loop (QA on #749). The next approach tries again:
   * `LazyPart` fetches it afresh once its short back-off has passed.
   */
  private refuseDoor(visitor: Visitor): void {
    visitor.doorRefused = true;
    this.parkRoot.add(this.creatureBubble.sprite);
    this.lastCreatureSaid = DOOR_REFUSED_LINE;
    this.creatureBubble.identity.item = ENTRANCE_ZONE;
    const mat = this.frame.toLocal(this.doormat.x, this.outsideGround(this.doormat.x, this.doormat.z), this.doormat.z, new Vector3());
    this.creatureBubble.anchorAt(mat.x, mat.y + LIBRARY_DOOR_LINE_HEIGHT, mat.z);
    this.creatureBubble.setText(DOOR_REFUSED_LINE);
    this.creatureLineFor = lineSeconds(DOOR_REFUSED_LINE);
  }

  // ------------------------------------------------------- the room's parts

  /** The reading room's own four walls' solids, as drawn (the west wall's two spans either side of the den's doorway among them). */
  get roomWalls(): readonly Solid[] {
    return this.furnishedRoom.roomWalls;
  }

  /**
   * The doorway frame round the reading room's way out (`doorFrames.ts`). It is
   * built with the room's shell, whose south wall it stands in, so it is there
   * only once the room is furnished: ask {@link furnished} first from anywhere
   * that runs before she has gone in (`World.doorwayExits` does).
   */
  get exitDoorFrame(): PlacedDoorFrame {
    return this.furnishedRoom.exitDoorFrame;
  }

  /** What `buildLibraryDenShell` built: the drawn den, its niche books and lanterns, and its bodies. */
  get denShell(): LibraryDenShell {
    return this.furnishedRoom.denShell;
  }

  /** The den's three walls' solids, as drawn: west, north, south (`den wall (…)` in {@link solids}). */
  get denWalls(): readonly Solid[] {
    return this.furnishedRoom.denShell.walls;
  }

  /** The lintel over the den's doorway, solid as drawn — from the secret shelf's top up to the wall's own. */
  get lintel(): Solid {
    return this.furnishedRoom.denShell.lintel;
  }

  /** The west wall's two spans and the den's lintel (the Artist's, hung here), one group, so they fade together while she is in the den. */
  get westWall(): Group {
    return this.furnishedRoom.westWall;
  }

  /** Their one material, the walls' green cloned, so fading it fades no other wall. */
  get westMaterial(): MeshToonMaterial {
    return this.furnishedRoom.westMaterial;
  }

  /** Every free-standing stack and its fade. */
  get stacks(): readonly StackFader[] {
    return this.furnishedRoom.stacks;
  }

  /**
   * **The secret shelf** (#719): the leaf on its hinge, its gold pull book,
   * and its one moving solid, as drawn — resting shut (`bookcase west-2`) or
   * open (along the den's south wall).
   */
  get secretShelf(): SecretLeaf {
    return this.furnishedRoom.secretShelf;
  }

  /** **The baby dragon on its nest of books** (#719, plan Step 13), in the den's far corner — `LibraryDen.ts`. */
  get den(): LibraryDen {
    return this.furnishedRoom.den;
  }

  /** **The library cat asleep on her pile of books** by the desk (#719, plan Step 13) — `LibraryCat.ts`. */
  get cat(): LibraryCat {
    return this.furnishedRoom.cat;
  }

  /** How many decorative books the shelves hold. */
  get bookCount(): number {
    return this.furnishedRoom.bookCount;
  }

  /**
   * **The readable books on their shelves** (#718), one per `BOOKS` entry, in
   * `SHELF_BOOKS`' order: each one's book, slot, mesh, own paint and room-local
   * spot. None until the room is furnished.
   */
  get shelfBooks(): readonly FurnishedShelfBook[] {
    return this.room?.shelfBooks ?? [];
  }

  /** **The owl librarian** (#718, plan Step 6), behind her desk — `LibraryOwl.ts`. */
  get owl(): LibraryOwl {
    return this.furnishedRoom.owl;
  }

  /** The owl, or null until the room is furnished — for whatever runs every frame whether or not she has been in. */
  get owlIfFurnished(): LibraryOwl | null {
    return this.room?.owl ?? null;
  }

  /** The room's light rig — for the checks (no black light, the darkest floor). */
  get lighting(): LibraryLighting {
    return this.furnishedRoom.lighting;
  }

  /** **Story time** (#718, plan Step 9, `storyTime.ts`) — built with the room. */
  get storyTime(): StoryTime {
    return this.furnishedRoom.storyTime;
  }

  /**
   * **The dressed building inside the plot the park was solved with.** The
   * plot's radius and the paths' clearance are the drawn shell's own bare
   * vertices (`libraryKit.ts`), so they agree by construction; what the plan
   * cannot see is the ink outline every part is dressed with, which the
   * manifest's bounding radius allows a hand's breadth for. Measured here, on
   * the dressed model, so a thicker outline is a build failure rather than a
   * neighbour's tree growing through the roof's ink.
   */
  private assertDressedInsideThePlot(): void {
    const reach = dressedReach(this.exterior.root);
    if (reach > LIBRARY_BOUNDING_RADIUS) {
      throw new Error(`Library: a dressed vertex (outline included) stands ${reach.toFixed(3)} m out, past the plot's bounding radius ${LIBRARY_BOUNDING_RADIUS.toFixed(3)}`);
    }
  }

  // --------------------------------------------------------------- state

  /** In the reading room: the sky's lights go off and the room lights itself. */
  get playerIsInside(): boolean {
    return this.occupancy.first?.inside ?? false;
  }

  /** Whether `player` is in the reading room or its den: either child. */
  isInside(player: Player): boolean {
    return this.occupancy.of(player)?.inside ?? false;
  }

  /** One of player one's changes of space is running (her iris). */
  get isChanging(): boolean {
    return this.occupancy.first?.spaces.isChanging ?? false;
  }

  /** Player one: the cushions, the chips, the story and the owl's card are hers. */
  private get player(): Player | null {
    return this.occupancy.first?.player ?? null;
  }

  /** The light of the lamps along the bookcases while she is in here, or null (`shelfLamps.ts`). */
  get shelfLight(): BulbPicture | null {
    return this.playerIsInside ? (this.room?.shelfLight ?? null) : null;
  }

  /** Where story time is: `'idle'`, `'gathering'`, `'reading'` or `'dispersing'`. */
  get storyPhase(): StoryPhase {
    return this.room?.storyTime.phase ?? 'idle';
  }

  /**
   * **A story, now** — the `/library?story=now` link (`Game.enterLibrarySpawn`):
   * begun on the first frame she is inside and the owl is free.
   */
  requestStoryTime(): void {
    if (this.room) this.room.storyTime.requestStoryTime();
    else this.storyWanted = true;
  }

  /**
   * Sitting on one of her story cushions (#718) — for `Game`'s "a tap anywhere
   * gets her up" and for the checks. True only while the cushion still has
   * her: a ride ended by anything else is not a seat.
   */
  get playerIsSeated(): boolean {
    return this.seatedOn !== null && (this.player?.riding ?? false);
  }

  /** `player` is on a story cushion that still has her: whichever child she is. */
  seatedOf(player: Player): boolean {
    if (player === this.player) return this.playerIsSeated;
    const actor = this.players?.of(player);
    const sitter = actor ? this.sitters.peek(actor) : undefined;
    return sitter !== undefined && sitter.seatedOn !== null && player.rideHolder === sitter.holder;
  }

  /** A press of hers, anywhere: up off her own cushion. */
  standUpOf(player: Player): void {
    if (player === this.player) return this.standUp();
    const actor = this.players?.of(player);
    if (actor) this.standUpOther(actor);
  }

  /** Where she stands outside: the plot's doormat, the one the paths are routed to. */
  get doormat(): { readonly x: number; readonly z: number } {
    return { x: this.deps.plot.entranceX, z: this.deps.plot.entranceZ };
  }

  /** Every solid the reading room made from its drawings, by name, with its physics handle — so a check can remove one and go red. */
  get solids(): readonly LibrarySolid[] {
    return this.room?.props.solids ?? [];
  }

  /** Every placement's footprint in the reading room, as it was held clear of the keep-outs. */
  get footprints(): readonly LibraryFootprint[] {
    return this.room?.props.footprints ?? [];
  }

  /**
   * Every top in the reading room **somewhere to land right now**, with its
   * drawn footprint — so a check can land a jump on each. The secret shelf's
   * is wherever its leaf rests, shut or open, and nowhere while it swings
   * (`SecretLeaf.standable`).
   */
  get standables(): readonly LibraryStandable[] {
    const room = this.room;
    if (!room) return [];
    const leaf = room.secretShelf.standable;
    return leaf ? [...room.props.standables, leaf] : room.props.standables;
  }

  /**
   * The drawn piece of the furniture `id` names (`LIBRARY_FURNITURE`'s ids:
   * `'story-chair'`, `'cushion-4'`…), or undefined — what story time's camera
   * (`storyCamera.ts`) is told its listeners and their reader sit on.
   */
  furniture(id: string): Object3D | undefined {
    return this.room?.pieces.get(id);
  }

  /** The building's name over its door, the owl's speech bubble (#718), and the creatures' (#719). */
  get screenLabels(): readonly ManagedLabel[] {
    return [this.nameLabel, this.owlBubble, this.creatureBubble];
  }

  /**
   * **The library's children, as residents for `NpcSystem` to run** (#718) —
   * read once, by `World`, when it builds the crowd, which is why the Library
   * is constructed before `NpcSystem` there. Each spec hands in its own
   * `LibraryKidDriver`; see `LibraryKids.ts` and `NpcSystem`'s `ResidentSpec`.
   */
  get residents(): readonly ResidentSpec[] {
    return this.kids.map((kid) => kid.spec);
  }

  /**
   * **The children, met again in the crowd** — one {@link LibraryKid} per plan,
   * once `World` has called {@link attachNpcs}; empty before. Story time (plan
   * Step 9) summons, sits and dismisses them through these; the checks measure
   * them.
   */
  get children(): readonly LibraryKid[] {
    return this.kidsAttached;
  }

  /** The secret shelf has landed open: the den's doorway is clear (#719). */
  get denOpen(): boolean {
    return this.room?.secretShelf.open ?? false;
  }

  /** The secret shelf's turn from shut, radians: 0 shut, π/2 open, in between mid-swing. */
  get secretShelfAngle(): number {
    return this.room?.secretShelf.angle ?? 0;
  }

  /** The last line the dragon or the cat was given to say (#719) — kept after the bubble goes, for the checks, which cannot read a sprite. */
  get lastCreatureLine(): string | null {
    return this.lastCreatureSaid;
  }

  attachPlayer(player: Player): void {
    this.occupancy.setFirst(player, this.controls);
  }

  /** The park's list of players (`players/ParkPlayers.ts`): the owl's card, the cushions, the cat, the dragon and the secret book are for whichever child asks. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }
  private players: ParkPlayers | null = null;
  /** Another child's own story cushion: the one she is sitting on, and what holds her there. */
  private readonly sitters = new PerPlayer<{ seatedOn: LibraryPlayerSeat | null; readonly holder: RideHolder }>((actor) => ({
    seatedOn: null,
    holder: { holding: 'a story cushion', letGo: () => this.standUpOther(actor), companion: 'not a ride' },
  }));

  /** `by` when she is a child other than player one; null for player one, and where nobody is named (a check, calling it bare). */
  private otherThanFirst(by?: Actor): Actor | null {
    return by && by.index > 0 ? by : null;
  }

  /** Somebody other than `by` is sitting on cushion `id`. */
  private cushionTaken(id: LibraryPlayerSeat, by: Actor | null): boolean {
    if (by !== null && this.seatedOn === id) return true;
    const players = this.players;
    if (!players) return false;
    for (const actor of players.all) if (actor !== by && this.sitters.peek(actor)?.seatedOn === id) return true;
    return false;
  }

  /** Another child down onto a cushion: {@link sit}, for her. */
  private sitOther(id: LibraryPlayerSeat, by: Actor): void {
    const { player } = by;
    const seat = this.room?.playerSeats.find((candidate) => candidate.id === id);
    const visitor = this.occupancy.of(player);
    if (!seat || !visitor?.inside || player.riding || visitor.spaces.isChanging || this.cushionTaken(id, by)) return;
    const sitter = this.sitters.of(by);
    player.beginRide(sitter.holder);
    player.setRidePose(LIBRARY_ORIGIN_X + seat.at.x, LIBRARY_FLOOR_Y, LIBRARY_ORIGIN_Z + seat.at.z, (seat.facing * Math.PI) / 180);
    player.ridePosture = 'listening';
    sitter.seatedOn = seat.id;
  }

  /** Another child up off her cushion: {@link standUp}, for her. */
  private standUpOther(by: Actor): void {
    const sitter = this.sitters.peek(by);
    if (!sitter || sitter.seatedOn === null) return;
    const seat = this.room?.playerSeats.find((candidate) => candidate.id === sitter.seatedOn);
    sitter.seatedOn = null;
    const { player } = by;
    if (player.rideHolder !== sitter.holder) return;
    const at = seat?.at ?? { x: player.position.x - LIBRARY_ORIGIN_X, z: player.position.z - LIBRARY_ORIGIN_Z };
    player.endRide({ x: LIBRARY_ORIGIN_X + at.x, y: LIBRARY_FLOOR_Y + (seat ? libraryCushionSize().top : 0), z: LIBRARY_ORIGIN_Z + at.z });
  }

  /** The other children on their cushions, a frame on: her own hop gets her up, and a ride something else ended leaves no seat. */
  private updateOtherSitters(): void {
    const players = this.players;
    if (!players?.shared) return;
    for (const actor of players.all) {
      const sitter = actor.index > 0 ? this.sitters.peek(actor) : undefined;
      if (!sitter || sitter.seatedOn === null) continue;
      if (actor.player.rideHolder !== sitter.holder) sitter.seatedOn = null;
      else if (actor.controls?.justPressed('jump') || (actor.controls?.moveAmount ?? 0) > 0.5) this.standUpOther(actor);
    }
  }

  /** A story player one sat through has ended: every other child still on her cushion has the Story listener card too, in her own things. */
  private cardForOtherListeners(): void {
    const players = this.players;
    if (!players) return;
    for (const actor of players.all) if (actor.index > 0 && this.sitters.peek(actor)?.seatedOn != null) discoverSecret(STORY_LISTENER_SECRET_ID, actor.store);
  }

  /** A child who is not player one, with her own controls: the doors open for her too, and the owl's card, the cushions, the cat, the dragon and the secret book are as much hers. The books and the story's camera are still player one's. */
  attachVisitor(player: Player, controls: SpaceTransitionControls): void {
    this.occupancy.add(player, controls);
  }

  /**
   * **Her line of pets, for the owl to keep clear of** — given by
   * `World.attachParade`, the one place her parade is introduced to the park,
   * as the train is given it. Each pet standing out of the backpack is somebody
   * the owl never flies into or comes down on.
   */
  attachParade(parade: { standing(): Iterable<Readonly<Vector3>> }): void {
    this.parade = parade;
  }

  /**
   * **Introduces the crowd's bodies to the Library** (#718): of every character
   * `NpcSystem` built, the ones driven by one of this Library's own drivers are
   * its children. `World` calls this once the crowd exists — the same
   * late-binding `Entrance.attachNpcs` uses, for the same reason: the crowd
   * needs the finished collision world, and the Library is built before it.
   * Throws if a child has no body, which means `World` never handed
   * {@link residents} to `NpcSystem`.
   */
  attachNpcs(all: readonly NpcCharacter[]): void {
    this.kidsAttached = this.kids.map((kid): LibraryKid => {
      const driver = kid.driver;
      const body = driver ? all.find((candidate) => candidate.driver === driver) : undefined;
      if (!driver || !body) {
        throw new Error(`Library: ${kid.plan.name} has no body in the crowd — World must hand library.residents to NpcSystem before library.attachNpcs`);
      }
      return { plan: kid.plan, driver, body, model: kid.model };
    });
  }

  /**
   * **The book reader the shelves open** (#718): `Game`'s one
   * {@link LibraryBookOpener}, the object the Cute-o-dex's bookmarks use too.
   * Late-bound, because the reader is DOM and WebGL built after the world; with
   * none attached — headless, or a check's own stub swapped back out — a Read
   * chip is offered and does nothing.
   */
  attachBookReader(opener: LibraryBookOpener | null): void {
    this.bookOpener = opener;
  }

  /**
   * Adopt a player restored into the reading room — being there is a position
   * plus the room switched on and the bounds bound, none of which a
   * constructor can do. A no-op for a park spawn.
   */
  adoptRestoredPlayer(): void {
    const visitor = this.occupancy.first;
    if (!visitor) return;
    const { player } = visitor;
    if (spaceAt(player.position.x, player.position.z) !== SPACE_LIBRARY) return;
    // `main.ts` loads the room's chunk before the game is built for a save
    // that restores in here (`interiorsToPreload`), so it is furnished by now.
    // If it is not — that load failed, or timed out — she is **never** put in
    // the room to have it furnished round her: a prop's solid made on top of
    // her is one she can never leave. On the first frame (`update`)
    // she is put on the doormat and taken in through the door, behind its
    // iris, to the spot she saved at, once the room is built. Not here: `Game`
    // puts her back on her saved spot after every adoption, so a move made now
    // would be undone (the Reptile House's lesson, #749).
    const room = this.room;
    if (!room) {
      console.error('Land of Good Places: restored into the Library reading room before it was loaded — see interiorsToPreload in world/interiors.ts. She waits at the door.');
      this.restoreInto = {
        x: player.position.x - LIBRARY_ORIGIN_X,
        z: player.position.z - LIBRARY_ORIGIN_Z,
        facing: (player.facing * 180) / Math.PI,
      };
      return;
    }
    visitor.inside = true;
    this.showRoom(true);
    visitor.spaces.holdOff();
    room.owl.enter();
    // The leaf as she was left: open if the save put her in the den, shut otherwise.
    this.setLeafFor(room, player.position.x - LIBRARY_ORIGIN_X, player.position.z - LIBRARY_ORIGIN_Z);
  }

  // --------------------------------------------------------------- doors

  /**
   * `/library`, and `/library?at=x,z&facing=deg` (`main.ts`'s `library`
   * `DeepLink`, through `Game.enterLibrarySpawn`): into the reading room —
   * **from anywhere, the room included** (a save written inside restores her
   * there before a link runs; the Reptile House's lesson). `at` is room-local
   * metres; without it, just inside the door, facing up the central aisle.
   *
   * With `sit` (`/library?sit=1`): she arrives sitting on that story cushion,
   * facing the storyteller's chair — stood on it and sat down behind the iris,
   * the Sit chip's own way down ({@link seatOn}), so the room opens on her
   * listening. `at` is then the cushion's own spot.
   */
  requestEnter(at?: { readonly x: number; readonly z: number; readonly facing?: number }, sit?: LibraryPlayerSeat): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    const { player } = visitor;
    this.changeToRoom(visitor, (room) => {
      const seat = sit === undefined ? undefined : room.playerSeats.find((candidate) => candidate.id === sit);
      this.enterRoom(visitor, seat ? { x: seat.at.x, z: seat.at.z, facing: seat.facing } : at);
      if (seat) this.seatOn(player, seat);
    });
    return true;
  }

  /** `/library-door`: outside, on the doormat at the foot of the steps, facing the door. */
  requestEnterDoor(): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.putOutside(visitor, this.frame.yaw + Math.PI));
    return true;
  }

  /**
   * `/library-den` (its deep link, plan Step 14): into the reading room, just
   * inside the secret den's doorway, looking in — the leaf open, because she is
   * in the den. A road for a developer's link, not a child's: a child finds the
   * den by pulling the book.
   */
  requestEnterDen(): boolean {
    return this.requestEnter(LIBRARY_DEN_DOORWAY_STAND);
  }

  /**
   * The front door's band, the room's exit, and the secret den's doorway (which
   * fires nothing: it tells `check:tap-spacing` no other chip may sit in the
   * doorway), for the checks and the invariants. Consumers that take index 0
   * or 1 are unaffected by the third (plan Decision 36).
   */
  doorBands(): PortalBand[] {
    return [libraryEntryBand(this.frame, this.plan), libraryExitBand(), libraryDenDoorway()];
  }

  /**
   * Inside, one list (#718, #719): the owl's Talk zone while she is at her
   * desk, a "Read it!" zone on every readable book,
   * the Pull zone on the secret shelf's gold book, the cat's Pet zone, and —
   * only once the shelf has landed open — the baby dragon's Say hi zone;
   * none of those while she is riding (sitting, Step 7), when the room offers
   * her nothing to walk to. And a Sit zone on each of her two story cushions,
   * always on (the one she sits on offers 'Get up'). Outside, the building's
   * entrance.
   */
  interactZones(by?: Actor): InteractZone[] {
    const room = this.room;
    const inside = by ? this.isInside(by.player) : this.playerIsInside;
    if (!inside || !room) return [this.exteriorEntranceZone()];
    const zones: InteractZone[] = [];
    if (!(by?.player ?? this.player)?.riding) {
      if (room.owl.atDesk) zones.push(room.owlZone);
      zones.push(...room.bookZones, room.pullZone, room.catZone);
      if (room.secretShelf.open) zones.push(room.dragonZone, room.dragonsBookZone);
    }
    zones.push(...this.sitZones(room));
    return zones;
  }

  /**
   * **Pull the book!** — the gold book on the secret shelf slides out with a
   * creak and the whole case swings away into the den (`SecretLeaf.pull`).
   * Only from inside, on her feet; false when nothing started (already open, or
   * mid-swing).
   */
  pullSecretBook(by?: Actor): boolean {
    const other = this.otherThanFirst(by);
    if (other) {
      const visitor = this.occupancy.of(other.player);
      if (!visitor?.inside || other.player.riding || visitor.spaces.isChanging) return false;
    } else if (!this.playerIsInside || this.player?.riding || this.isChanging) return false;
    return this.furnishedRoom.secretShelf.pull();
  }

  /**
   * **The leaf open, now, silently** — for the checks and the label scenes that
   * want the den without the pull (`check:labels`'s dragon visit, plan Step
   * 13), and the guard's road. The den shows from this frame.
   */
  openDenInstantly(): void {
    const room = this.furnishedRoom;
    room.secretShelf.openInstantly();
    this.syncDen(room);
  }

  /**
   * **Up off her story cushion** (#718) — the 'Get up' chip, a jump
   * ({@link update}), or a tap anywhere (`Game.ts`'s `onTap`: Jim's nap rule,
   * *"tapping anywhere, clicking anywhere … wakes them"*). A safe no-op when
   * she is not sitting, so `Game` can call it unasked — `Hotel.wakeNap`'s
   * shape.
   *
   * **Up where she sat, on the cushion's top** — where her feet were before
   * she sat: she walks up onto the cushion to sit down (a low solid within a
   * step, PR #722), so getting up stands her back on it, and she walks off
   * its edge, one step down. The hotel nap's way off a mattress
   * (`Hotel.wakeNap`), not the breakfast chair's: a chair's seat is inside the
   * chair and within her table's reach, while a cushion is a soft solid open
   * on every side, and **its top is where she stands on it**. `endRide` is
   * given that top — the surface her feet find there, which the put-down rule
   * (`world/dismount.ts`, clause 2: "a solid's top is such a surface, as it is
   * under her feet") accepts as it stands and hands back unchanged; were it
   * ever not clear or not connected, the same rule would move her, as it does
   * for every seat. At story time this keeps her where she listened, between
   * the children on their cushions, rather than popping her a stride sideways
   * into them. Nothing here steps her off a seat by hand.
   */
  standUp(): void {
    if (this.seatedOn === null) return;
    const seat = this.room?.playerSeats.find((candidate) => candidate.id === this.seatedOn);
    this.seatedOn = null;
    const player = this.player;
    if (!player?.riding) return;
    const at = seat?.at ?? { x: player.position.x - LIBRARY_ORIGIN_X, z: player.position.z - LIBRARY_ORIGIN_Z };
    const top = seat ? libraryCushionSize().top : 0;
    player.endRide({ x: LIBRARY_ORIGIN_X + at.x, y: LIBRARY_FLOOR_Y + top, z: LIBRARY_ORIGIN_Z + at.z });
  }

  update(context: FrameContext): void {
    const { dt } = context;
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) visitors[i]!.spaces.update(dt);
    this.updateNameLabel();
    // The creature bubble's hold — in the room, or over the door after a room
    // that could not be fetched ({@link refuseDoor}).
    if (this.creatureLineFor > 0) {
      this.creatureLineFor -= dt;
      if (this.creatureLineFor <= 0) this.creatureBubble.setText(null);
      else this.creatureBubble.updateScreenSize(this.deps.camera);
    }
    const first = this.occupancy.first;
    if (!first) return;
    const { player } = first;
    // Whoever the room is alive for: player one while she is in it, else the child who is.
    const someone = first.inside ? first : this.someoneInside();
    const room = this.room;
    if (room) {
      // The plan's order: story → owl → glow → seated jump. Story time first, so
      // a story begun this frame flies this frame; then the owl (her words, her
      // shush, her life and the recommended book's glow), then the seat. A
      // story is player one's: its clock counts while she is in.
      room.storyTime.update(dt, first.inside);
      room.storyBook.update(dt, room.storyTime, this.bookOpener);
      // In the den the owl cannot see her, so no "Shhh!" there (plan item 8);
      // story time goes on regardless — its clock counts in the room or the den.
      if (someone) room.owl.update(dt, context.elapsed, someone.player, someone.spaces.isChanging, this.deps.camera, this.playerInDen(someone.player));
    }
    if (this.seatedOn !== null) this.updateSeated(player, context);
    this.updateOtherSitters();
    if (someone && room) {
      this.dressBooks(room);
      this.updateSecretLeaf(room, someone.player, dt, context.elapsed);
      this.updateCreatures(room, someone.player, dt, context.elapsed);
      // The stacks fade for player one's camera; with only another child in, they stand solid.
      if (first.inside) this.fadeStacks(room, player, dt);
      else this.standStacks(room, dt);
    }
    // A save that restored her in the room before it was here: in through the
    // door now, behind its iris, which holds until the room is built.
    const restore = this.restoreInto;
    if (restore && !first.spaces.isChanging) {
      this.restoreInto = null;
      // Out of the empty room at once, onto the doormat — where she stays,
      // told why, if the room cannot be fetched (`refuseDoor`).
      this.standOutside();
      this.controls.snapCamera();
      this.changeToRoom(first, () => this.enterRoom(first, restore));
    }
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      const her = visitor.player;
      // **Fetch the room's chunk on approach** — only fetch, not build, so
      // walking up costs nothing; the door then builds it behind its iris
      // without waiting on the network. Entering is still what furnishes it.
      if (!room && !visitor.inside && Math.hypot(her.position.x - this.frame.x, her.position.z - this.frame.z) < LIBRARY_PREFETCH_RADIUS) {
        LIBRARY_ROOM.load().catch(() => {
          // The door asks again, and says so if it still cannot.
        });
      }
      // A second child standing in the room without having come through its door (put down beside player one): it is where she is.
      if (visitor.index > 0 && !visitor.inside && !visitor.spaces.isChanging && room && spaceAt(her.position.x, her.position.z) === SPACE_LIBRARY) this.adopt(visitor);
      if (!visitor.spaces.isChanging && !her.riding) this.checkDoorways(visitor);

      // Nobody falls out of the world: a slipped trigger lands her back at the arrival.
      if (visitor.inside && !visitor.spaces.isChanging && her.position.y < LIBRARY_FLOOR_Y - 2) { // flat-ok: two metres under the reading room's floor; the library is its own flat space at (-600, -600), off the sphere
        this.enterRoom(visitor);
        visitor.controls.snapCamera();
      }
    }
  }

  /** A child in the room or its den, the first there is; null for an empty library. */
  private someoneInside(): Visitor | null {
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) if (visitors[i]!.inside) return visitors[i]!;
    return null;
  }

  /** Somebody is in the secret den: it is drawn, lit, and its wall and leaf are out of the way. */
  private anyoneInDen(): boolean {
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) if (visitors[i]!.inside && this.playerInDen(visitors[i]!.player)) return true;
    return false;
  }

  /** `visitor` is standing in the room, put there by something that is not its door: it is where she is. */
  private adopt(visitor: Visitor): void {
    visitor.inside = true;
    this.showRoom(true);
    visitor.spaces.holdOff();
  }

  dispose(): void {
    // Nothing per-frame to tear down: the room's meshes and lights live in the scene graph.
  }

  // ------------------------------------------------------------ private

  /** The name pill: screen-constant like every name, wanted outside and within a name's reach of the camera. */
  private updateNameLabel(): void {
    if (this.playerIsInside) {
      this.nameLabel.withhold();
      return;
    }
    const camera = this.deps.camera;
    const at = this.nameLabel.sprite.getWorldPosition(this.from);
    this.nameLabel.updateScreenSize(camera.worldUnitsPerPixel, at.distanceTo(camera.focusPoint));
  }

  /**
   * **A Sit chip on each of her two story cushions** (#718) — always on while
   * she is inside, story or no story. The library's children take the other
   * three cushions at story time, so these two never have to refuse her.
   *
   * The breakfast chair's shape (`Hotel.ts`), down to the two details that are
   * easy to leave out and expensive to leave out:
   *
   * - **`selectableWhileRiding`.** Sitting is a ride as far as the engine
   *   cares, and a zone is not offered while riding unless it says so: without
   *   it, sitting down would eat every chip, the way back up included.
   * - **No chip that refuses.** Sitting on one cushion, the other offers
   *   nothing (a tap anywhere gets her up first); `sit` would refuse a child
   *   who is already sitting, and a chip that appears and then does nothing
   *   teaches a six-year-old that chips sometimes lie.
   *
   * The seat is the stand: she walks onto the cushion and sits where she
   * stands, so the stand spot is the cushion's own middle.
   */
  private sitZones(room: FurnishedRoom): InteractZone[] {
    return room.playerSeats.map((seat): InteractZone => ({
      id: `library-sit:${seat.id}`,
      label: 'a story cushion',
      x: LIBRARY_ORIGIN_X + seat.at.x,
      y: LIBRARY_FLOOR_Y + 1,
      z: LIBRARY_ORIGIN_Z + seat.at.z,
      pickRadius: SIT_PICK_RADIUS,
      standX: LIBRARY_ORIGIN_X + seat.at.x,
      standZ: LIBRARY_ORIGIN_Z + seat.at.z,
      standRadius: SIT_STAND_RADIUS,
      selectableWhileRiding: true,
      verb: 'Sit',
      highlight: highlightObject(seat.piece),
      // A cushion is one child's: whoever sat down first. There are two.
      everyone: true,
      actions: (by) => {
        const other = this.otherThanFirst(by);
        if (other) {
          if (this.sitters.peek(other)?.seatedOn === seat.id) return [{ id: 'get-up', label: LIBRARY_CHIPS.getUp, run: () => this.standUpOther(other) }];
          if (other.player.riding) return [];
          if (this.cushionTaken(seat.id, other)) return takenChip('Taken', 'seat');
          return pressAction(LIBRARY_CHIPS.sit, () => this.sitOther(seat.id, other), 'seat');
        }
        if (this.seatedOn === seat.id) return [{ id: 'get-up', label: LIBRARY_CHIPS.getUp, run: () => this.standUp() }];
        if (this.player?.riding) return [];
        if (this.cushionTaken(seat.id, null)) return takenChip('Taken', 'seat');
        return pressAction(LIBRARY_CHIPS.sit, () => this.sit(seat.id), 'seat');
      },
    }));
  }

  /**
   * **Down onto a story cushion** (#718): the breakfast chair's shape
   * (`beginRide`, then `setRidePose`) and the castle banquet's rule for where
   * her root goes — **the floor**, never the cushion's top. The cushion is cut
   * to `KID_HIP_HEIGHT` ({@link assertCushionsAreSeats}), so with her legs
   * hanging straight down (`ridePose.ts`'s `'listening'`; the rig has no knee)
   * her feet land on the floor and her hips on the cushion. She faces the
   * storyteller's chair. The posture is set **after** `beginRide`, which
   * resets it to `'seated'`.
   */
  private sit(id: LibraryPlayerSeat): void {
    const player = this.player;
    const seat = this.room?.playerSeats.find((candidate) => candidate.id === id);
    if (!player || !seat || !this.playerIsInside || player.riding || this.isChanging || this.cushionTaken(id, null)) return;
    this.seatOn(player, seat);
  }

  /**
   * The sitting itself, {@link sit}'s and the `sit` link's ({@link
   * requestEnter}, behind the iris, where `sit`'s guard against a change of
   * space would refuse it): the ride, the pose on the floor at the cushion,
   * facing the chair, and the posture after `beginRide` has reset it.
   */
  private seatOn(player: Player, seat: PlayerSeat): void {
    player.beginRide(this.cushionHolder);
    player.setRidePose(LIBRARY_ORIGIN_X + seat.at.x, LIBRARY_FLOOR_Y, LIBRARY_ORIGIN_Z + seat.at.z, (seat.facing * Math.PI) / 180);
    player.ridePosture = 'listening';
    this.seatedOn = seat.id;
  }

  /**
   * While she sits: a jump gets her up. Read here, not in `Player`, because
   * `Player.update` returns early for the whole time she rides and never
   * reaches its own jump (`Hotel.update`'s nap, the same reason). And a ride
   * that something else ended leaves no seat behind it — or every later tap
   * would try to stand up a child who is already standing.
   */
  private updateSeated(player: Player, context: FrameContext): void {
    if (!player.riding) {
      this.seatedOn = null;
      return;
    }
    if (context.input.justPressed('jump')) this.standUp();
  }

  /**
   * Every book she has read to its end stands grey with its ribbon, from the frame its bookmark is filed.
   * `reader`: whose save is asked. The frame's is player one's while she is in the room, else the first child who is.
   */
  private dressBooks(room: FurnishedRoom, reader: Pick<typeof gameStore, 'get'> = this.frameReader()): void {
    const state = reader.get();
    for (const placed of room.shelfBooks) placed.setRead(isBookRead(state, placed.book.id));
  }

  /** Whose read books the shelves show between pictures: player one's while she is in, else the first child's who is. */
  private frameReader(): Pick<typeof gameStore, 'get'> {
    const all = this.players?.all;
    if (!all || this.playerIsInside) return gameStore;
    for (let i = 1; i < all.length; i += 1) if (this.isInside(all[i]!.player)) return all[i]!.store;
    return gameStore;
  }

  /** The shelves were dressed for one picture's child ({@link booksInPicture}), and not yet put back. */
  private dressedForPicture = false;

  /**
   * **The books each child has read are grey in her own picture** (two
   * players, each with her own save): before picture `index` is drawn the
   * shelves are dressed from its child's save, if she is in the room, and
   * `null`, after the last, puts them back as the frame left them. A book
   * both have read, or neither, is not touched (`setRead` keeps what it
   * shows). In one shared picture the frame's reader stands ({@link frameReader}).
   */
  booksInPicture(index: number | null): void {
    const { room } = this;
    if (!room) return;
    const actor = index === null ? null : (this.players?.at(index) ?? null);
    if (actor && this.isInside(actor.player)) {
      this.dressedForPicture = true;
      this.dressBooks(room, actor.store);
    } else if (this.dressedForPicture && index === null) {
      this.dressedForPicture = false;
      this.dressBooks(room);
    }
  }

  /**
   * **The secret shelf, every frame inside** (#719): its own clock (the
   * twinkle, the slide, the swing), then **the guard** (plan Decision 24) — if
   * she is in the den with the leaf shut and not swinging, it opens at once,
   * silently: a jet pack over the west wall or a hand-typed `/library?at=`
   * into the den must never leave her sealed in, and the leaf is never swung
   * through her. Then the den's visibility and the west wall's fade, both
   * asked of `libraryDenContains`, the one owner of "she is in the den".
   */
  private updateSecretLeaf(room: FurnishedRoom, player: Player, dt: number, elapsed: number): void {
    const leaf = room.secretShelf;
    leaf.update(dt, elapsed);
    const inDen = this.anyoneInDen();
    if (inDen && !leaf.open && !leaf.swinging) {
      leaf.openInstantly();
      console.warn('Library: she was in the secret den with the shelf shut — the guard opened it (nobody is ever sealed in)');
    }
    this.syncDen(room);
    room.eastWallFader.fadeTowards(this.playerInOlderRoom(player) ? 1 : 0, dt);
    room.eastWallFader.group.visible = room.eastWallFader.alpha > 0;
    // In the den, the wall and the open leaf are both between her and the
    // camera all the time: not see-through, but gone, each leaving its line on
    // the floor (26 Dec 2026).
    room.westWallFader.fadeTowards(inDen ? 0 : 1, dt);
    if (inDen) leaf.fader.fadeTowards(0, dt);
    room.lighting.lightDen(inDen);
  }

  /**
   * **The creatures, every frame inside** (#719), after the leaf and its guard
   * (so a child just found in the den meets the dragon in the same frame the
   * guard opens it): the cat always; the dragon while the den is drawn — no
   * one sees it otherwise, and it only ever meets her in there with the shelf
   * open. Then their one bubble's hold.
   */
  /** Her feet, room-local — one record rewritten every frame, for the dragon. */
  private readonly herInRoom = { x: 0, z: 0 };

  private updateCreatures(room: FurnishedRoom, player: Player, dt: number, elapsed: number): void {
    room.cat.update(dt, elapsed);
    if (this.denRoot.visible) {
      const her = this.herInRoom;
      her.x = player.position.x - LIBRARY_ORIGIN_X;
      her.z = player.position.z - LIBRARY_ORIGIN_Z;
      room.den.update(dt, elapsed, her, this.playerInDen(player), room.secretShelf.open, this.bookOpener?.isOpen() ?? false);
    }
  }

  /**
   * **A creature says a line** — the Reptile House's `say` shape: the bubble
   * names the zone it answers (its `item`), hangs over the speaker (`at`,
   * room-local), and holds `lineSeconds` long, the one rule the hotel's and
   * the owl's lines are held by.
   */
  private sayCreature(item: string, text: string, at: { readonly x: number; readonly y: number; readonly z: number }): void {
    this.lastCreatureSaid = text;
    this.room?.owl.giveWayToAPress();
    // Back in the room if the door last borrowed it (`refuseDoor`).
    if (this.creatureBubble.sprite.parent !== this.roomRoot) this.roomRoot.add(this.creatureBubble.sprite);
    this.creatureBubble.identity.item = item;
    this.creatureBubble.anchorAt(at.x, at.y, at.z);
    this.creatureBubble.setText(text);
    this.creatureLineFor = lineSeconds(text);
  }

  /** Leaving the library: whatever a creature was saying stops, the cat settles, and the dragon will say hello on the next visit. */
  private leaveCreatures(): void {
    this.creatureBubble.setText(null);
    this.creatureLineFor = 0;
    this.room?.den.leave();
    this.room?.cat.leave();
  }

  /** Is she in the older readers' room? `libraryOlderContains`, asked of her room-local feet. */
  private playerInOlderRoom(player: Player): boolean {
    return libraryOlderContains(player.position.x - LIBRARY_ORIGIN_X, player.position.z - LIBRARY_ORIGIN_Z);
  }

  /** Is she in the secret den? `libraryDenContains`, asked of her room-local feet. */
  private playerInDen(player: Player): boolean {
    return libraryDenContains(player.position.x - LIBRARY_ORIGIN_X, player.position.z - LIBRARY_ORIGIN_Z);
  }

  /**
   * **The den shows only when there is a way to see it** (plan Decision 25):
   * while the leaf has moved off shut, or she is in there. Shut, the dragon's
   * horns and the den's walls would otherwise stand over the 5.2 m west wall
   * for the camera to see, and give the secret away.
   */
  private syncDen(room: FurnishedRoom): void {
    this.denRoot.visible = room.secretShelf.angle > 0 || this.anyoneInDen();
  }

  /** The leaf for a spot she is being put at: open if the spot is in the den, shut otherwise. */
  private setLeafFor(room: FurnishedRoom, localX: number, localZ: number): void {
    if (libraryDenContains(localX, localZ)) room.secretShelf.openInstantly();
    else room.secretShelf.closeInstantly();
    this.syncDen(room);
  }

  /** A stack (or the open leaf) between the camera and her eases translucent; one that is not, back to solid. */
  private fadeStacks(room: FurnishedRoom, player: Player, dt: number): void {
    const camera = this.deps.camera.camera.position;
    this.cameraLocal.set(camera.x - LIBRARY_ORIGIN_X, camera.y - LIBRARY_FLOOR_Y, camera.z - LIBRARY_ORIGIN_Z);
    const localX = player.position.x - LIBRARY_ORIGIN_X;
    const localZ = player.position.z - LIBRARY_ORIGIN_Z;
    const feet = player.position.y - LIBRARY_FLOOR_Y; // flat-ok: height above the reading room's own flat floor, in its own space off the sphere
    const inDen = this.anyoneInDen();
    for (const stack of room.faders) {
      if (inDen && stack === room.secretShelf.fader) continue;
      let hides = false;
      for (const up of [0.3, 1, 1.7]) {
        this.from.set(localX, feet + up, localZ);
        if (stack.hides(this.from, this.cameraLocal)) {
          hides = true;
          break;
        }
      }
      stack.fadeTowards(hides ? STACK_FADED_ALPHA : 1, dt);
    }
  }

  /** Every stack back to solid, with nobody's camera to fade one for; the open leaf stays out of the way of a child in the den. */
  private standStacks(room: FurnishedRoom, dt: number): void {
    const inDen = this.anyoneInDen();
    for (const stack of room.faders) {
      if (inDen && stack === room.secretShelf.fader) continue;
      stack.fadeTowards(1, dt);
    }
  }

  private checkDoorways(visitor: Visitor): void {
    const { player, spaces } = visitor;
    // The path she took this frame, stride by stride on a dash — see
    // `tapSpacing.ts`'s `bandWalkedThrough`.
    if (!visitor.inside) {
      // The cooldown guards the band that just fired: she is put down on the
      // doormat, well outside the entry band, and must not be pulled straight
      // back in. Inside, the arrival is 1.8 m from the exit band, so the exit
      // is checked from the first frame (the Reptile House's solidity review).
      if (spaces.settling) return;
      const band = libraryEntryBand(this.frame, this.plan);
      // **A door that could not open stays shut until she has stepped away
      // from it.** Its room failed to load (`refuseDoor`): firing again every
      // time the cooldown ran out, while she stood in the doorway or pushed
      // into it, would close and open the iris about once a second — a
      // flashing screen (the Reptile House's, QA on #749). One clear try per
      // approach.
      if (visitor.doorRefused) {
        if (Math.hypot(player.position.x - band.centreX, player.position.z - band.centreZ) > band.halfAlong + DOOR_STEP_AWAY) {
          visitor.doorRefused = false;
        }
        return;
      }
      if (bandWalkedThrough(band, player)) {
        this.changeToRoom(visitor, () => this.enterRoom(visitor), 'door');
      }
      return;
    }
    if (bandWalkedThrough(libraryExitBand(), player)) {
      spaces.throughDoor(() => this.putOutside(visitor));
    }
  }

  private enterRoom(visitor: Visitor, at?: { readonly x: number; readonly z: number; readonly facing?: number }): void {
    const { player } = visitor;
    // Every road in refuses a sitting child, so this is a belt: nobody is put
    // somewhere new still sitting on a cushion she has left.
    if (visitor.index === 0) this.standUp();
    // Coming in from the park (or a link): a visit. Already inside — a link
    // typed from the room, or the fall rescue below — it is not, and the owl
    // does not greet her twice.
    const room = this.furnishedRoom;
    const arriving = !visitor.inside;
    visitor.inside = false;
    // Nobody else is in: the room is made ready for a visit. With the other
    // child already in it, it is left as she has it.
    const alone = !this.occupancy.any;
    visitor.inside = true;
    this.showRoom(true);
    const spot: LocalPoint = at ?? LIBRARY_ARRIVAL;
    const facing = ((at?.facing ?? LIBRARY_ARRIVAL.facing) * Math.PI) / 180;
    player.teleportTo(LIBRARY_ORIGIN_X + spot.x, LIBRARY_FLOOR_Y, LIBRARY_ORIGIN_Z + spot.z, facing);
    if (alone) {
      // The leaf is open exactly when she is put down in the den (a link, a
      // restore); from the door it is shut, so the trick is there to find.
      this.setLeafFor(room, spot.x, spot.z);
      // A fresh visit starts with every stack, the leaf and the west wall solid.
      for (const fader of room.faders) fader.setAlpha(1);
      room.westWallFader.setAlpha(1);
    } else this.syncDen(room);
    this.dressBooks(room);
    if (alone || visitor.index === 0) {
      room.eastWallFader.setAlpha(this.playerInOlderRoom(player) ? 1 : 0);
      room.eastWallFader.group.visible = room.eastWallFader.alpha > 0;
    }
    // The owl's welcome is for player one, whose card it is about.
    if (arriving && visitor.index === 0) room.owl.enter();
  }

  /**
   * **The reading room's open area**, for the put-down rule
   * (`world/dismount.ts`): `libraryStandSpots`, the single owner of every spot
   * a child must be able to stand on in here — the arrival, the doorway, the
   * desk, every seat's front, every readable book's stand. World metres.
   */
  openArea(): OpenAreaPoint[] {
    return libraryStandSpots().map((spot) => ({ x: LIBRARY_ORIGIN_X + spot.x, z: LIBRARY_ORIGIN_Z + spot.z }));
  }

  /**
   * **She has been taken somewhere else, by something that is not this room's
   * own door.** The room stops being where she is, as walking out would leave
   * it; no teleport and no play bounds, which the space she was taken to owns.
   * The checks move her between spaces this way (`check:exits`'
   * `releaseEverywhere`, `check:tap-spacing`); nothing in the game does.
   */
  releasePlayer(): void {
    const first = this.occupancy.first;
    if (first?.inside) this.goneOut(first);
  }

  /** {@link releasePlayer}, for any child: a second child put down at player one's side from in here. */
  releaseVisitor(player: Player): void {
    const visitor = this.occupancy.of(player);
    if (visitor?.inside) this.goneOut(visitor);
  }

  /**
   * `visitor` is out of the library. The last child out leaves the room as
   * every visit finds it ({@link leaveRoom}) and undrawn. With a child still
   * in it the room stays drawn and alive for her; a story, which is player
   * one's, ends when it is player one who goes.
   */
  private goneOut(visitor: Visitor): void {
    visitor.inside = false;
    if (!this.occupancy.any) {
      this.showRoom(false);
      this.leaveRoom();
      return;
    }
    const room = this.room;
    if (room && visitor.index === 0 && room.storyTime.phase !== 'idle') {
      // Mid-story: the children go back to their aisles and the owl to her desk, as `leaveRoom` has them.
      room.storyTime.abort();
      room.storyBook.putAway();
      room.owl.leave();
    }
  }

  /**
   * **Player one out on the doormat**, under the name and with the argument
   * this had when the building kept one player: `check:undrawn-still` and
   * `check:umbrella-arm` call it by name, and `scripts/` is not typechecked.
   */
  private standOutside(facing?: number): void {
    const first = this.occupancy.first;
    if (first) this.putOutside(first, facing);
  }

  /**
   * Out on the doormat ({@link wayOut}), facing `facing` (radians): away from
   * the door on leaving, the default; at it for the door link.
   */
  private putOutside(visitor: Visitor, facing = this.wayOut().facing): void {
    if (visitor.index === 0) this.standUp();
    this.goneOut(visitor);
    const out = this.wayOut();
    visitor.player.teleportTo(out.x, out.y, out.z, facing);
  }

  /**
   * **Where the front door puts her on the way out** — the doormat at the foot
   * of the steps, facing away from the door. The one owner: the door's own exit
   * ({@link standOutside}) and the park map's "you are here" from the reading
   * room or the den (#789) both read it.
   */
  wayOut(): WayOut {
    const mat = this.doormat;
    return { x: mat.x, y: this.outsideGround(mat.x, mat.z), z: mat.z, facing: this.frame.yaw };
  }

  /**
   * **Out through the front door now, from the reading room or the den** — the
   * park map's pick from inside (#789). The door's own change of space and its
   * own midpoint ({@link standOutside}); `then` runs once the iris has opened
   * on her outside — the iris's own `opened`.
   */
  leaveNow(then: () => void, player?: Player): boolean {
    const visitor = player ? this.occupancy.of(player) : this.occupancy.first;
    if (!visitor || visitor.player.riding || !visitor.inside || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.putOutside(visitor), undefined, then);
    return true;
  }

  /** The owl's open book, for story time's camera, or null when she is not reading (`storyBook.ts`). */
  get storyBook(): StoryBook | null {
    const book = this.room?.storyBook ?? null;
    return book?.showing ? book : null;
  }

  /**
   * The room as she leaves it: story time over, the owl back at her desk,
   * every visit starting with the leaf shut (a restore into the den opens it
   * again, so the trick is there to find), the creatures settled.
   */
  private leaveRoom(): void {
    const room = this.room;
    if (room) {
      room.storyTime.abort();
      room.storyBook.putAway();
      room.owl.leave();
      room.secretShelf.closeInstantly();
      this.syncDen(room);
    }
    this.leaveCreatures();
  }

  /**
   * **The ground outside at `(x, z)`, asked of the physics world** (#891):
   * the drawn step, the plinth or the terrain — whatever she would land on
   * from three metres over the terrain there. Runtime only: during
   * construction the world has not been built (`ground.ts`).
   */
  private outsideGround(x: number, z: number): number {
    return groundUnder(this.physics, x, z, terrainHeight(x, z) + 3);
  }

  /**
   * **The reading room and its children appear and vanish together.** The
   * children's models hang under {@link kidsRoot}, not {@link roomRoot} (its
   * transform is not the identity), so whoever shows or hides the room goes
   * through here — the one place both are written.
   */
  private showRoom(visible: boolean): void {
    this.roomRoot.visible = visible;
    this.kidsRoot.visible = visible;
  }

  /**
   * **Everybody the owl must never fly into or come down on** (`LibraryOwl`'s
   * `wouldTouch`): the child — her collision radius and her height — every pet
   * of hers standing out of the backpack, and the library's three children.
   * Each as an upright cylinder from where its feet are; a pet as tall as the
   * child (shorter in fact, so the owl only ever waits a little higher over
   * one). One record, rewritten for each and read at once.
   */
  private *owlBystanders(): Generator<Readonly<OwlBystander>> {
    const one = this.bystander;
    const player = this.player;
    if (player) {
      one.what = 'the child';
      one.x = player.position.x;
      one.y = player.position.y;
      one.z = player.position.z;
      one.radius = PLAYER_RADIUS;
      one.height = KID_HEIGHT;
      yield one;
    }
    for (const kid of this.kidsAttached) {
      one.what = kid.plan.name;
      one.x = kid.body.position.x;
      one.y = kid.body.position.y;
      one.z = kid.body.position.z;
      one.radius = NPC_RADIUS;
      one.height = KID_HEIGHT;
      yield one;
    }
    if (!this.parade) return;
    for (const at of this.parade.standing()) {
      one.what = 'a pet';
      one.x = at.x;
      one.y = at.y;
      one.z = at.z;
      one.radius = PARADE_MEMBER_RADIUS;
      one.height = KID_HEIGHT;
      yield one;
    }
  }

  /** Story time's view of her: on one of her cushions, and where her feet are, room-local. */
  private listener(): StoryListenerView {
    const view = this.listenerView;
    view.seated = this.playerIsSeated;
    const at = this.player?.position;
    if (at) {
      view.feet.x = at.x - LIBRARY_ORIGIN_X;
      view.feet.y = at.y - LIBRARY_FLOOR_Y; // flat-ok: her height above the reading room's own flat floor, in its own space off the sphere
      view.feet.z = at.z - LIBRARY_ORIGIN_Z;
    }
    return view;
  }

  /**
   * **A readable book's zone** (#718): on the book itself, a metre over the
   * floor (where a tap on a book on a low shelf lands); stood at its slot's
   * stand, in front of the case, facing it; the rainbow round the book's own
   * mesh; and one chip, "Read it!", which opens that book through the attached
   * opener — the paper book over the paused park. The book the owl is
   * recommending — the one glowing on its shelf — says "Read me!" instead.
   */
  private shelfBookZone(room: LibraryRoomContent, placed: FurnishedShelfBook): InteractZone {
    const { book, slot, mesh, local } = placed;
    return {
      id: shelfBookZoneId(book.id),
      label: book.title,
      x: LIBRARY_ORIGIN_X + local.x,
      y: LIBRARY_FLOOR_Y + 1,
      z: LIBRARY_ORIGIN_Z + local.z,
      chipY: LIBRARY_FLOOR_Y + mesh.position.y + DISPLAY_BOOK_HEIGHT + BOOK_CHIP_CLEAR,
      pickRadius: SHELF_BOOK_PICK_RADIUS,
      standX: LIBRARY_ORIGIN_X + slot.stand.x,
      standZ: LIBRARY_ORIGIN_Z + slot.stand.z,
      verb: 'Read',
      highlight: highlightObject(mesh),
      actions: () =>
        pressAction(
          room.owl.recommendedBookId === book.id ? LIBRARY_CHIPS.readGlowing : LIBRARY_CHIPS.read,
          () => {
            this.bookOpener?.open(book.id);
          },
          'book',
          // This book, in its own cover (`ui/thingIcon.ts`).
          { kind: 'book', book },
        ),
    };
  }

  /**
   * **The owl's Talk zone** (#718): on the owl, a metre over the floor, picked
   * within {@link OWL_PICK_RADIUS}; stood at the desk's front
   * (`LIBRARY_DESK_STAND`), facing her across the desk; the rainbow round the
   * owl herself. One chip: "Get a library card!" until she has one, then "Say
   * hello!" — both the one press, `LibraryOwl.talk`, which knows which it is.
   * Offered only while the owl is at her desk ({@link interactZones}): the
   * selection caches her box where it first finds her, so a zone that
   * followed her flight would ring the desk while she sat on the story chair.
   */
  private buildOwlZone(room: LibraryRoomContent): InteractZone {
    const spot = LIBRARY_LIBRARIAN_SPOT;
    // Her own card and her own recommendation: the child at the desk.
    const talk = (by?: Actor): void => {
      const other = this.otherThanFirst(by);
      if (other) room.owl.talk(other.player, other.store);
      else if (this.player) room.owl.talk(this.player);
    };
    return {
      id: OWL_ZONE_ID,
      label: 'the librarian',
      x: LIBRARY_ORIGIN_X + spot.x,
      y: LIBRARY_FLOOR_Y + 1,
      z: LIBRARY_ORIGIN_Z + spot.z,
      pickRadius: OWL_PICK_RADIUS,
      standX: LIBRARY_ORIGIN_X + LIBRARY_DESK_STAND.x,
      standZ: LIBRARY_ORIGIN_Z + LIBRARY_DESK_STAND.z,
      verb: 'Talk',
      highlight: highlightObject(room.owl.handle.root),
      everyone: true,
      actions: (by) =>
        hasLibraryCard((this.otherThanFirst(by)?.store ?? gameStore).get())
          ? pressAction(LIBRARY_CHIPS.hello, talk, 'book', livePicture('library:owl', room.owl.handle.root, FACE_ON))
          : pressAction(LIBRARY_CHIPS.getCard, talk, 'book', LIBRARY_CARD_THING),
    };
  }

  /**
   * **The secret shelf's Pull zone** (#719): on the gold book where it stands
   * while the leaf is shut, a metre over the floor; stood at
   * `LIBRARY_SECRET_STAND`, in front of the case, facing it; the rainbow round
   * the book itself; and one chip, **Pull the book!** — offered only while the
   * leaf is shut and not swinging. Otherwise it offers nothing at all, which
   * makes it unselectable (`world/Selection.ts`), so the selection's cached box
   * for a book that has swung away is never consulted (plan Decision 35).
   */
  private secretBookZone(room: LibraryRoomContent): InteractZone {
    const leaf = room.secretShelf;
    const at = leaf.shutBookRoom;
    return {
      id: LIBRARY_SECRET_BOOK_ZONE,
      label: 'the special book',
      x: LIBRARY_ORIGIN_X + at.x,
      y: LIBRARY_FLOOR_Y + 1,
      z: LIBRARY_ORIGIN_Z + at.z,
      pickRadius: SHELF_BOOK_PICK_RADIUS,
      standX: LIBRARY_ORIGIN_X + LIBRARY_SECRET_STAND.x,
      standZ: LIBRARY_ORIGIN_Z + LIBRARY_SECRET_STAND.z,
      standRadius: PULL_STAND_RADIUS,
      verb: 'Pull',
      highlight: highlightObject(leaf.pullBook),
      everyone: true,
      actions: () => (leaf.open || leaf.swinging ? [] : pressAction(LIBRARY_CHIPS.pull, (by) => this.pullSecretBook(by), 'book', livePicture('library:secretBook', leaf.pullBook, FACE_ON))),
    };
  }

  /**
   * **The library cat's Pet zone** (#719): on the cat, a metre over the floor,
   * picked within {@link CAT_PICK_RADIUS}; stood at `LIBRARY_CAT_STAND`, in
   * front of her pile, within {@link CAT_STAND_RADIUS}; the rainbow round the
   * pile and the cat together; one chip, **Pet the cat!** (`LibraryCat.pet`,
   * which ignores a second press inside its guard — the chip stays, and the
   * stroke she gave a moment ago is still going).
   */
  private buildCatZone(room: LibraryRoomContent): InteractZone {
    return {
      id: CAT_ZONE_ID,
      label: 'the library cat',
      x: LIBRARY_ORIGIN_X + LIBRARY_CAT_PILE.x,
      y: LIBRARY_FLOOR_Y + 1,
      z: LIBRARY_ORIGIN_Z + LIBRARY_CAT_PILE.z,
      pickRadius: CAT_PICK_RADIUS,
      standX: LIBRARY_ORIGIN_X + LIBRARY_CAT_STAND.x,
      standZ: LIBRARY_ORIGIN_Z + LIBRARY_CAT_STAND.z,
      standRadius: CAT_STAND_RADIUS,
      verb: 'Pet',
      highlight: highlightObject(room.cat.group),
      everyone: true,
      actions: () => pressAction(LIBRARY_CHIPS.pet, () => room.cat.pet(), 'paw', livePicture('library:cat', room.cat.group, FACE_ON)),
    };
  }

  /**
   * **The baby dragon's Say hi zone** (#719): on the dragon, a metre over the
   * floor, picked within {@link DRAGON_PICK_RADIUS}; stood at
   * `LIBRARY_DRAGON_STAND`, within {@link DRAGON_STAND_RADIUS}; the rainbow
   * round the dragon itself. Offered only once the secret shelf has landed
   * open ({@link interactZones}): shut, nobody knows it is there.
   */
  private buildDragonZone(room: LibraryRoomContent): InteractZone {
    return {
      id: DRAGON_ZONE_ID,
      label: 'the baby dragon',
      x: LIBRARY_ORIGIN_X + LIBRARY_DRAGON_NEST.x,
      y: LIBRARY_FLOOR_Y + 1,
      z: LIBRARY_ORIGIN_Z + LIBRARY_DRAGON_NEST.z,
      pickRadius: DRAGON_PICK_RADIUS,
      standX: LIBRARY_ORIGIN_X + LIBRARY_DRAGON_STAND.x,
      standZ: LIBRARY_ORIGIN_Z + LIBRARY_DRAGON_STAND.z,
      standRadius: DRAGON_STAND_RADIUS,
      // Reached from every side of the dragon, not only its stand (LibraryDen's DRAGON_REACH_RADIUS).
      reachX: LIBRARY_ORIGIN_X + LIBRARY_DRAGON_NEST.x,
      reachZ: LIBRARY_ORIGIN_Z + LIBRARY_DRAGON_NEST.z,
      verb: 'Say hi',
      highlight: highlightObject(room.den.dragon.root),
      everyone: true,
      actions: () => pressAction(LIBRARY_CHIPS.sayHi, (by) => room.den.sayHi(this.otherThanFirst(by)?.store), 'star', livePicture('library:dragon', room.den.dragon.root, FACE_ON)),
    };
  }

  /** The long book the dragon guards: "Read it!" opens it at her ribbon, and the dragon listens. */
  private buildDragonsBookZone(room: LibraryRoomContent): InteractZone {
    return {
      id: DRAGONS_BOOK_ZONE_ID,
      label: DRAGONS_BOOK.title,
      x: LIBRARY_ORIGIN_X + LIBRARY_DRAGONS_BOOK.x,
      y: LIBRARY_FLOOR_Y + 1,
      z: LIBRARY_ORIGIN_Z + LIBRARY_DRAGONS_BOOK.z,
      pickRadius: DRAGONS_BOOK_PICK_RADIUS,
      standX: LIBRARY_ORIGIN_X + LIBRARY_DRAGONS_BOOK_STAND.x,
      standZ: LIBRARY_ORIGIN_Z + LIBRARY_DRAGONS_BOOK_STAND.z,
      verb: 'Read',
      highlight: highlightObject(room.den.longBook.book),
      actions: () =>
        pressAction(
          LIBRARY_CHIPS.read,
          () => {
            if (this.bookOpener?.open(DRAGONS_BOOK.id)) room.den.listen();
          },
          'book',
          { kind: 'book', book: DRAGONS_BOOK },
        ),
    };
  }

  /**
   * The building from outside: one zone over its body and its doormat, no
   * actions (walking through the doorway is what enters), its stand spot the
   * band's own centre — `Hotel.exteriorEntranceZone`'s shape and reasoning.
   */
  private exteriorEntranceZone(): InteractZone {
    const band = libraryEntryBand(this.frame, this.plan);
    const plot = this.deps.plot;
    const reach = Math.hypot(plot.entranceX - plot.x, plot.entranceZ - plot.z);
    return {
      // Nothing is pressed: a tap on it walks whoever tapped to the door.
      everyone: true,
      id: ENTRANCE_ZONE,
      label: 'The Library',
      x: plot.x,
      y: this.outsideGround(plot.x, plot.z),
      z: plot.z,
      pickRadius: reach + 0.5,
      standX: band.centreX,
      standZ: band.centreZ,
    };
  }
}

/**
 * **How deep the skirt under the plinth must run**: the lowest ground round
 * the plinth and the steps, in the building's own frame (its base at local
 * y 0), and a hand's breadth past it — the stone carried on into the ground
 * wherever the planet, or a wave of it, falls away from a building that stands
 * square to the up at its centre.
 */
export function librarySkirtDepth(frame: LibraryFrame, plan: LibraryExteriorPlan): number {
  const local = new Vector3();
  let lowest = 0;
  const ground = (x: number, z: number): void => {
    const at = frame.foot(x, z);
    lowest = Math.min(lowest, frame.toLocal(at.x, terrainHeight(at.x, at.z), at.z, local).y);
  };
  for (let x = -plan.plinthHalfX; x <= plan.plinthHalfX + 1e-6; x += 0.5) {
    ground(x, plan.plinthBackZ);
    ground(x, plan.stepFrontZ);
  }
  for (let z = plan.plinthBackZ; z <= plan.stepFrontZ + 1e-6; z += 0.5) {
    ground(-plan.plinthHalfX, z);
    ground(plan.plinthHalfX, z);
  }
  return -lowest + SKIRT_MARGIN;
}

/** How far past the lowest ground round the plinth its skirt runs. */
const SKIRT_MARGIN = 0.3;

/**
 * How deep a piece standing out in front of the steps must run under the base
 * to meet the ground everywhere under it — the lowest ground over the
 * rectangle `|x| <= halfWidth`, `fromZ..toZ`, building-local, and
 * {@link SKIRT_MARGIN} past it. The ramp's sides, as the skirt's.
 */
function libraryGroundDepthUnder(frame: LibraryFrame, halfWidth: number, fromZ: number, toZ: number): number {
  const local = new Vector3();
  let lowest = 0;
  for (let x = -halfWidth; x <= halfWidth + 1e-6; x += halfWidth / 2) {
    for (let z = fromZ; z <= toZ + 1e-6; z += (toZ - fromZ) / 4) {
      const at = frame.foot(x, z);
      lowest = Math.min(lowest, frame.toLocal(at.x, terrainHeight(at.x, at.z), at.z, local).y);
    }
  }
  return -lowest + SKIRT_MARGIN;
}

/**
 * **How far to move the building along its own up so a child can walk onto its
 * step anywhere along it.** Metres; negative lowers it.
 *
 * The ground along the front of the lower tread, a few centimetres out where
 * her feet are before she steps up, in the building's own frame. The middle
 * of it — where the path arrives — is set level with the base, so the path's
 * paving meets the step's foot and the riser there is the drawn one. Unless
 * that leaves the lowest point along the front with a riser past
 * `BUILDING_STEP_UP` (less a 0.1 m margin): then the building goes down to
 * there, and the middle of the step is a little sunk in the lawn instead.
 */
export function libraryBaseSink(frame: LibraryFrame, plan: LibraryExteriorPlan): number {
  const groundAt = (across: number): number => {
    const at = frame.foot(across, plan.stepFrontZ + 0.1);
    return frame.toLocal(at.x, terrainHeight(at.x, at.z), at.z, new Vector3()).y;
  };
  let lowest = Infinity;
  for (let across = -plan.plinthHalfX; across <= plan.plinthHalfX + 1e-6; across += 0.5) lowest = Math.min(lowest, groundAt(across));
  const steepest = BUILDING_STEP_UP - 0.1 - plan.stepTop;
  return Math.min(groundAt(0), lowest + steepest);
}
