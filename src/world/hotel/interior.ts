import { buildDoorFrame, doorFrameSolid, drawnClearOfFrame, type DoorFrameKit, type PlacedDoorFrame } from '../../art/models/doorFrames';
import {
  BoxGeometry,
  type PerspectiveCamera,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  type Object3D,
  PlaneGeometry,
  SpotLight,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { glbCanvasTexture } from '../../art/style/glb';
import { isDrawn } from '../../core/drawn';
import { addCeiling } from '../ceilings';
import { lineSeconds } from '../../ui/speechTiming';
import { LiftAlcove } from '../lift/LiftAlcove';
import { PLAYER_RADIUS } from '../../core/constants';
import { CloseUp } from '../../art/closeUp';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { terrainHeight } from '../terrain';
import { hexToCss, PALETTE } from '../../core/palette';
import { ART } from '../../art/style/artPalette';
import { lerp, Rng, smoothstep } from '../../core/mathUtils';
import { mosaicTexture } from '../../core/textures';
import type { FrameContext } from '../../core/types';
import type { Physics, Solid } from '../../physics/Physics';
import { hasWalk, type CreatureHandle } from '../../art/style/asset';
import type { Player, RideHolder } from '../../entities/Player';
import type { OpenAreaPoint, RideExit } from '../dismount';
import type { InteriorControls } from '../building';
import type { LevelConnectors } from '../levelConnectors';
import { groundUnder } from '../building/ground';
import type { LiftPanelSource } from '../building/liftRide';
import { INTERIOR_LIFT, interiorMaterial, softMaterial } from '../building/parts';
import {
  basinParts,
  buildBasin,
  buildPan,
  buildPrivacyRoof,
  panParts,
  panReachBehind,
  TOILET_APPROACH,
  TOILET_THING,
  ToiletRoutine,
} from '../building/Toilets';
import { highlightObject, type HighlightTarget } from '../highlight';
import { livePicture, type ModelThing } from '../../ui/thingIcon';
import { cornerClosedSpans, segmentsMinusGaps } from '../wallRuns';
import { joinWalls, wallRun, wallSpan, type WallBlock } from '../joinedWalls';
import { toonMaterial, solid, decal, inkTint } from '../../art/style/materials';
import {
  BED_MATTRESS_TOP,
  BRIDGE_RAIL_TILE,
  createBreakfastBowl,
  createBreakfastChair,
  createBreakfastTable,
  createBridgeNewel,
  createBridgeRailing,
  createChandelier,
  createDiscoBall,
  createEntranceDoors,
  createGameBoy,
  createGrandStaircase,
  createHotelBed,
  createLandingNosing,
  createPetBed,
  createPetBowl,
  HOTEL_SHARED_GLB,
  type HotelKit,
  createReceptionDesk,
  createStraightStaircase,
  createYoursDoor,
  LANDING_HEIGHT,
  LANDING_SLAB_MAX,
  LANDING_SLAB_MIN,
  LOBBY_MIN_WALL_HEIGHT,
  STAIR_INNER_RADIUS,
  STAIR_OUTER_RADIUS,
  STAIR_RAIL_RADIUS,
  STAIR_RISE,
  STAIR_SWEEP,
  STAIR_TREADS,
  STRAIGHT_RISE,
  STRAIGHT_RUN,
  STRAIGHT_TREADS,
  STRAIGHT_WALK_WIDTH,
  type BreakfastKind,
  type SlidingDoorsHandle,
} from '../../art/models/hotelAssets';
import { petBedFit, type PetBedFit } from './petBedFit';
import { createRipikaStatue, type RipikaStatueHandle } from '../../art/models/ripikaStatue';
import { dressForSeason, measurePetFit, outfitToDraw, wearOutfit } from '../../art/models/petClothes';
import { createPet, PET_KINDS, type PetKind } from '../../art/models/pets';
import { visibleReachXZ } from '../../art/style/measure';
import { shopItem } from '../building/shops/catalogue';
import { KeeperFace } from '../KeeperFaces';
import { createKeeper, type KeeperHandle } from '../../art/models/keeper';
import { KEEPER_LOOKS } from '../../art/models/keeperLooks';
import { KID_SKIN_TONES } from '../../art/models/kid';
import { crowdClothes, crowdHair } from '../../art/models/kidLooks';
import { CharacterModel } from '../../entities/CharacterModel';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { ManagedLabel } from '../../ui/LabelManager';
import type { IsoCamera } from '../../core/IsoCamera';
import {
  bedsideTable,
  buffetCounter,
  BUFFET_TOP,
  DECAL_STEP,
  sofaPlan,
  cloud,
  crystalCluster,
  crystalColumn,
  crystalPlanter,
  createDiscoSparkle,
  ARTWORK_COUNT,
  paintedPicture,
  type DiscoSparkle,
  fishShape,
  flatStar,
  floorChevron,
  flowerTuft,
  CONVEX_PARTS,
  hedge,
  lilyPond,
  napBlanket,
  napZGlyph,
  porthole,
  rainbowRing,
  rainbowRug,
  roundRug,
  rug,
  sconce,
  seaweed,
  sofa,
  sunburst,
  trellisArch,
  trellisArchTimber,
  petWardrobe,
} from './dressing';
import { createWardrobe } from '../../art/models/wardrobe';
import { WardrobeDoors } from './wardrobeDoors';
import { PetWardrobeErrands, type PetWardrobeParade } from './petWardrobe';
import { hotelResidents } from './HotelGuests';
import { measureTop, type PropPart } from '../measuredTop';
import { HotelProps, type PropSolid, type RoomKeepOut } from './place';
import { HotelLighting, pendantLight } from './lighting';
import type { ResidentSpec } from '../../entities/npc';
import type { WayOut } from '../wayOut';
import { saveFlags, type SaveFlags } from '../../state/flags';
import { gameStore, walksInParade } from '../../state';
import { flagsOf } from '../../state/profile';
import type { CharacterStore } from '../../state/store';
import { ZONE_HEIGHT_TOLERANCE, pressAction, type InteractZone } from '../interact';
import { OwnSweep, PerPlayer, type Actor, type ParkPlayers } from '../players';
import type { PlayerControls } from '../../core/input/PlayerControls';
import { LiftChooser } from '../../ui/LiftChooser';
import { Stay } from './stay';
import { FloorFader } from '../building/floorFade';
import {
  BREAKFAST,
  clearFloorAround,
  type ClearRect,
  CORRIDOR,
  GARDEN_FLOOR,
  HOTEL_FLOORS,
  hotelDoorBands,
  LIFT_ALCOVE_DEPTH,
  LOBBY,
  LOBBY_FOYER_GROWTH,
  LOBBY_HALFZ_BEFORE_RECEPTION,
  OCEAN_FLOOR,
  RECEPTION_ORIGIN_SHIFT,
  RECEPTION_ROOM_DEPTH,
  ROOMS,
  roomFor,
  SUITE,
  SUITE_PARTITION_HALF,
  WALL_HALF_DEPTH,
  SUITE_BED_SPOTS,
  SUITE_BED_HALF_X,
  SUITE_BED_HALF_Z,
  SUITE_BEDSIDE_X,
  SUITE_BEDSIDE_Z,
  BEDSIDE_TABLE_RADIUS,
  SUITE_CRYSTAL_SPOTS,
  petBedSlots,
  petBedPitch,
  MIDDLE_BEDROOM_INDEX,
  SUITE_DOOR_WIDTH,
  SUITE_PARTITION_HEIGHT,
  type HotelDoorBand,
  type HotelRoom,
  type Mezzanine,
  mezzanineWalkConnectors,
  mezzanineHidesPoint,
  type SuitePartition,
  type WallSide,
  SUITE_WARDROBE,
  SUITE_WARDROBE_FRONT_Z,
  SUITE_WARDROBE_STAND,
  SUITE_WARDROBE_DRESSING_SPOT,
  SUITE_WARDROBE_DRESSING_REACH,
  suiteWardrobeBand,
  wardrobeFootprint,
  SUITE_PET_WARDROBE_STAND,
  petWardrobeFootprint,
} from './layout';
import {
  bandContains,
  bandWalkedThrough,
  distanceToBand,
  TAP_FINGER_METRES,
} from '../tapSpacing';
import { HotelLift } from './HotelLift';
import { HotelCinematic, type Shot } from './cinematic';
import { PLAZA } from '../paths';
import { spaceAt, SPACE_GARDEN } from '../spaces';
import type { SpaceManager, SpaceTransitionControls } from '../SpaceManager';
import type { Occupancy, Visitor } from '../occupancy';
import { AUTO_DOOR_REACH, AUTO_DOOR_SIDE, easeDoor } from './Hotel';
import { loadHotelInsideKit } from '../../art/models/hotelInsideKit';
import { SuiteTv, type TvWatch } from './tv/SuiteTv';
import { TvInPane } from './tv/TvInPane';
import type { ParkView } from './tv/shows';
import type { PetTablePlace } from '../../entities/parade/ParadeMember';
import type { IconName } from '../../core/icons';
import { Eating } from '../../entities/Eating';
import { BOWL_REACH } from '../../entities/eatingPose';
import type { Expression } from '../../art/style/faces';
import { layBreakfast, type Breakfast } from './breakfast';

/** What a bedside table's solids say they are (`Physics.infoOf`), so a measure reports the kind by name. */
export const BEDSIDE_KIND = 'hotel bedside table';

/** What her walk-in wardrobe's solids say they are (`Physics.infoOf`) — see `layout.ts`'s `SUITE_WARDROBE`. */
export const WARDROBE_KIND = 'hotel wardrobe';

/**
 * **Did she just walk into her wardrobe?** The same question every doorway
 * here asks — the line she walked this frame, against the band
 * (`bandWalkedThrough`, so a long stride cannot step over it) — and one more:
 * that she was **outside** it a frame ago. Walking in is what opens her
 * clothes; standing in it is not, so a save restored inside it, or a body
 * stood there by hand, does not open it until she walks out and in again.
 * The one owner: `HotelInterior.checkWardrobe` asks it every frame, and
 * `check:hotel`'s probe 35 asks it of a body it walks in.
 */
export function walkedIntoWardrobe(walker: Parameters<typeof bandWalkedThrough>[1]): boolean {
  const band = suiteWardrobeBand();
  const from = walker.previousPosition;
  return !bandContains(band, from.x, from.z) && bandWalkedThrough(band, walker);
}

/**
 * How long the room's light and the sleep glyphs take to fade in or out at
 * the edges of a nap, in seconds — the follow-up half of issue #279 (Jim,
 * 18 Aug 2026: *"the lighting should dim when sleeping and the background
 * change to stars and a moon, plus animated z symbols float off the player
 * and all their pets"*). Short enough that the fade settles well before a
 * child taps to wake herself back up, long enough that the room visibly
 * *dims* rather than the lights snapping — see `Hotel.update`'s own easing
 * of {@link napDim}. A nap itself has no fixed length any more — see
 * {@link Hotel.wakeNap}.
 */
const NAP_FADE_SECONDS = 0.7;

/** A corridor statue's plinth: its radius at the foot, and its height. */
const STATUE_PLINTH_RADIUS = 0.95;
const STATUE_PLINTH_TOP = 0.4;
/**
 * **The floor between two statues: her width, and room to turn round in.**
 *
 * Any gap she can hop into she must be able to walk out of, so the gap is
 * sized from her, not from the corridor. At a 3.0 m pitch there was 1.10 m
 * between two plinths, and she is 1.24 m (`PLAYER_RADIUS`, the same for every
 * child): she could not walk in, but one hop at the gap's mouth dropped her
 * into the wedge behind it, against the wall, where no arrow key moved her
 * (re-review of #801, at (-594.00, 1116.92)). With this much over her width
 * she walks into a gap and back out of it like any other bit of floor.
 */
const STATUE_GAP = 2 * PLAYER_RADIUS + 0.16;

/** Her body, as a stand spot is asked about: her own radius and her own height. */
const STANDING_BODY = { radius: PLAYER_RADIUS, height: KID_HEIGHT } as const;
/** How far over a room's floor (y = 0) a stand spot is asked, so the floor itself is not in the way. */
const STAND_LIFT = 0.1;
/** How far over her feet the floor under her is looked for — under any ceiling, over any step. */
const FEET_LOOK = 0.5;

/**
 * **A corridor statue — a pet stood on a plinth — and the solids it is.**
 *
 * The plinth was its only collider, on the reasoning that anything able to
 * reach the pet is already stopped by the plinth. It is not: the plinth is
 * 0.4 m, under the step she walks up (`BUILDING_STEP_UP`), so she stepped onto
 * it and stood 0.83 m from the puff statue's axis, inside the puff (review of
 * #801). So a statue is two discs, both round, so neither is a hollow box she
 * could be caught inside: a disc pushes her out from its middle wherever she is:
 *
 * - **the plinth**, its own radius, to its 0.4 m top;
 * - **the pet**, from the floor to the top of the figure as drawn, as wide as
 *   any of it reaches from its axis (`visibleReachXZ`, outlines included), and
 *   with as much of a top as a foot could stand on — every pet's head is an
 *   ear, a tuft or a dome a few centimetres across (`measureTop`, as posed), so
 *   the width rule holds nobody on one.
 *
 * Every number is measured off the model built here, so a resized pet moves
 * its solid with it. The model's origin is the floor under the plinth's middle.
 */
function petStatue(kind: PetKind): { model: Group; top: number; footprint: number; parts: PropPart[]; solidAs: PropSolid[] } {
  const model = new Group();
  model.name = `hotel.petStatue.${kind}`;
  const plinth = solid(
    new Mesh(new CylinderGeometry(0.85, STATUE_PLINTH_RADIUS, STATUE_PLINTH_TOP, 16), softMaterial(PALETTE.stonePink)),
  );
  plinth.position.y = STATUE_PLINTH_TOP / 2;
  const pet = createPet(kind);
  model.add(plinth, pet.root);
  // Measured in the pet's own frame, stood on the floor, then lifted.
  const figure = measureTop(pet.root);
  const reach = visibleReachXZ(pet.root);
  // Jim, 25 Dec 2026: "the ripika statues should also have santa hats". Only worn: her solid is measured without it.
  if (kind === 'ripika') dressForSeason('pet.ripika', pet);
  pet.root.position.y = STATUE_PLINTH_TOP;
  const top = STATUE_PLINTH_TOP + figure.top;
  return {
    model,
    top,
    // The disc guests and doorways keep clear of: the plinth, or the pet if
    // any of it reaches further (none does today; probe 34 asserts it).
    footprint: Math.max(STATUE_PLINTH_RADIUS, reach),
    parts: [
      { x: 0, z: 0, radius: STATUE_PLINTH_RADIUS, top: STATUE_PLINTH_TOP },
      { x: 0, z: 0, radius: reach, top, topHalf: figure.topHalf },
    ],
    // In the physics world (#891), the same two as drawn: the plinth, and
    // the pet stood on it — two hulls, so the plinth's rim round the pet is
    // still a step, where one hull of both would slope it away.
    solidAs: [
      { drawn: plinth, shape: 'hull' },
      { drawn: pet.root, shape: 'hull' },
    ],
  };
}

/**
 * How far off its own bed, in metres, a companion starts that trot — toward
 * +Z, which in every bedroom is the doorway side of the room (`petBedRowsZ`
 * tiles its rows from the north wall *southward* toward the hall door), so it
 * arrives from the direction she herself walked in from.
 *
 * **Exactly halfway to the next row**, which is the only distance that is
 * clear of two things at once: its own bed's footprint behind it, and the next
 * row's ahead. A hand-picked 0.7 m looks fine on an empty floor and stands
 * inside the neighbouring canopy the moment a child owns enough companions to
 * fill two rows — a small instance of exactly the "two numbers kept in step by
 * hand" trap CLAUDE.md opens with, so this is derived from `layout.ts`'s own
 * {@link petBedPitch} rather than typed.
 */
function petBedtimeRunUp(bed: PetBedFit): number {
  return petBedPitch(bed) / 2;
}

/**
 * How high above the mattress top a napping child's own origin (her **feet** —
 * `CharacterModel.root` is at the soles) is set, in metres.
 *
 * She lies flat (`'sleeping'`, `entities/ridePose.ts`), so this is not a seat
 * height: it is how far her *back* floats off the mattress, and it is the
 * whole of whether the quilt drapes over her or she pokes through it. Measured
 * on the real rig against the real `napBlanket` — see `check:hotel` probe 16,
 * which asserts the measurement rather than restating this number.
 */
const NAP_LIE_HEIGHT = 0.16;

/**
 * Where her feet go along the bed, in bed-local metres — the +Z (foot) end of
 * the 2 m bed.
 *
 * The `'sleeping'` posture swings her whole length back from her feet along
 * −Z, so this one number decides where her head lands: at 0.61, with a 1.36 m
 * rig, the head is at −0.75 — on the pillow the bed asset authors at its −Z
 * end, and clear of the quilt, which starts at −0.48. Again: measured, and
 * asserted by probe 16 rather than trusted.
 */
const NAP_FEET_Z = 0.61;

/** Number of "Z" glyphs in one sleeper's own burst — enough to read as a
 *  cluster (z, Z, ZZZ) without cluttering a small bedroom. See
 *  `Hotel.buildNapGlyphs`. */
const NAP_Z_COUNT = 3;
/** Seconds one glyph takes to rise from its sleeper and fully fade out —
 *  issue #279's second follow-up, Jim 24 Aug 2026: *"live longer"*. Was
 *  1.8 s; a glyph now lingers most of two seconds longer. */
const NAP_Z_CYCLE_SECONDS = 3.4;
/**
 * How far a glyph climbs over one cycle, metres — the same request: *"rise
 * much higher"*. Was 0.8 m; this is 75% further.
 *
 * Capped by the room, not just the request: {@link SUITE}'s own `wallHeight`
 * is 3 m, her reclined head sits at ~0.7 m, and {@link NAP_Z_PLAYER_Y} +
 * {@link NAP_Z_FOREHEAD_UP} already spend ~0.55 m of that headroom before a
 * glyph even starts rising — so a climb picked without checking the ceiling
 * (an early pass here tried 2.4 m) sends every glyph straight through the
 * bedroom roof. 1.4 m keeps the highest point (~2.66 m) a genuine ~0.3 m
 * clear of the 3 m ceiling.
 */
const NAP_Z_RISE = 1.4;
/**
 * How tightly one burst's {@link NAP_Z_COUNT} glyphs bunch together at
 * launch, in seconds between the first and the last — Jim, 24 Aug 2026:
 * *"appear sporadically in bursts"*, not the old one-at-a-time drip (each
 * glyph used to be spaced a full {@link NAP_Z_CYCLE_SECONDS} apart, evenly,
 * forever). Small enough that all three are rising together and read as one
 * cluster; see {@link NAP_Z_BURST_PERIOD_SECONDS} for the pause between
 * clusters.
 */
const NAP_Z_BURST_SPREAD_SECONDS = 0.6;
/**
 * How often one sleeper's burst repeats, in seconds. Chosen so a burst
 * (launch spread + one glyph's full rise-and-fade) finishes well before the
 * next one starts — {@link NAP_Z_BURST_SPREAD_SECONDS} + {@link
 * NAP_Z_CYCLE_SECONDS} ≈ 4 s of glyphs, then a silent ≈4 s pause before the
 * next cluster — so the rhythm reads as "burst, gap, burst" rather than a
 * metronome. `Hotel.makeNapGlyphSet` seeds each sleeper's own phase from a
 * different RNG draw, so the player's bursts and a pet's own do not land in
 * lockstep either.
 */
const NAP_Z_BURST_PERIOD_SECONDS = 8;
/**
 * Height of the *starting* point of a glyph's rise above her feet-anchored
 * root, metres — reclined and lying flat, that root sits at almost exactly
 * her own head's real world height (measured directly: both ~0.71 m off the
 * suite floor), so this doubles as "clearance above her head". Jim, 24 Aug
 * 2026: *"start about 50cm above their head, not right on the surface of
 * their body"*. Combined with {@link NAP_Z_FOREHEAD_UP} below, a glyph is
 * already floating a genuine half-metre clear of her the moment it spawns,
 * before {@link NAP_Z_RISE} lifts it further — and, per that constant's own
 * doc comment, not so much clearance that the two together leave no
 * headroom before the ceiling.
 */
const NAP_Z_PLAYER_Y = 0.46;
/** The same "already floating, not on the skin" clearance for a laid-down
 *  pet's own head, above the top of its cushion — also ceiling-budgeted
 *  alongside {@link NAP_Z_RISE}, the same way {@link NAP_Z_PLAYER_Y} is. */
const NAP_Z_PET_Y = 0.5;
/**
 * Nudges the player's own glyph anchor from the skull's centre out to her
 * *forehead* — Jim, 24 Aug 2026: *"come from the character's forehead, not
 * their mid-head."* She lies flat on her back to nap (`applySleepingRidePose`'s
 * quarter turn), so her local "face forward" axis, which points at whatever is
 * in front of her standing up, now points straight up in world space, and her
 * local "up" (toward the crown) now points back toward the pillow, along
 * world −Z. So her forehead — forward and a little up on her own face,
 * relative to the skull's centre — sits a touch *higher* (added to world Y)
 * and a little *less far back toward the pillow* (subtracted from the world
 * -Z head-height offset below) than the mid-head point the previous round
 * anchored on. Both are small: a forehead is a few centimetres of face, not
 * a few centimetres of neck.
 */
const NAP_Z_FOREHEAD_UP = 0.09;
const NAP_Z_FOREHEAD_LESS_BACK = 0.05;
/** The glyphs' own size and colour — the park's marker-pen ink, matching
 *  `flatStar`'s and `floorChevron`'s self-lit decals. Jim, 24 Aug 2026:
 *  *"about 2x in size"* — was 0.22 m. */
const NAP_Z_SIZE = 0.44;
const NAP_Z_COLOUR = PALETTE.markerSky;

/** How long the lobby celebrates a check-in. Long enough to see, short enough to want again. */
const CHEER_SECONDS = 2.4;

/** How long the star over the suite door blinks at a child with no key. */
const REFUSE_SECONDS = 1.8;
/** What holds a child who is in the wardrobe: being dressed (`ui/DressUpScene.ts`), and walking out of it (`ui/StepOut.ts`). */
const IN_THE_WARDROBE: ReadonlySet<string> = new Set(['her wardrobe', 'her walk out of her wardrobe']);
/** How far short of the corridor's end wall the suite's lock stops her: its half thickness and her radius (see `suiteLockSolid`). */
const SUITE_LOCK_REACH = 0.92;
/** How far past that wall a child with no key is still taken for one who came through the doorway. No other room is within 200 m. */
const SUITE_LOCK_BEYOND = 12;

/**
 * How far back the camera stands to look at a painting, and through what.
 *
 * Tuned as a pair (QA, 7 Aug 2026): the old 1.15 m through a 24° lens showed
 * a 0.49 m-tall slice of a 1.25 m painting — "have a proper look" at the
 * middle fifth. 1.6 m through 46° frames 1.36 m: the whole canvas plus a lip
 * of frame, still inside the 1.9 m the child herself stands back, so she is
 * behind the lens, not in the shot.
 */
const ART_VIEW_DISTANCE = 1.6;
const ART_VIEW_FOV = 46;

/** Height of a hung picture's centre. Module-wide: `hangOnWalls` hangs at it
 *  and `clearOfGlass` tests window overlap against the band around it. */
const PICTURE_Y = 1.9;

/** Clear air demanded between a picture's frame and a pane's edge, metres. */
const PICTURE_GLASS_MARGIN = 0.15;

/**
 * How far a hung picture stands proud of its wall's own face, metres — the
 * one number `hangOnWalls`' placement and `clearOfGlass`'s occlusion search
 * both need, so a picture is never hung this far off one and tested against
 * the mezzanine's shadow at another (issue #271's own class of bug, guarded
 * against rather than repeated).
 */
const PICTURE_WALL_INSET = 0.31;

/**
 * The breakfast tables' flat top, metres — the asset's own figure. Exported
 * for `check:hotel`, which stands a child on one and hops her over one.
 */
export const TABLE_TOP = 0.74;

/** The food moment: how long the camera takes to arrive, and how long it stays. */
const FOOD_EASE_SECONDS = 2.5;
const FOOD_HOLD_SECONDS = 1.9;
/** How long the pet takes to trot over. Inside the ease, so it arrives on camera. */
const FOOD_TROT_SECONDS = 2.1;

/** The top of the hotel, in storeys — what the dial's right-hand end means. */
const TOP_STOREY = 50;

/** How close a tap must land to a wall's "Look out" pane to select it. */
const WINDOW_PICK_RADIUS = 2.2;

/**
 * How solid the lobby's overhang stays while it is hiding the player.
 *
 * Not zero. The castle's cutaway removes a storey you are standing under
 * because it is simply in the way; the lobby's gallery is the composition —
 * a child under the arch should still see the deck, the balustrade and the
 * colonnade overhead, just see *through* them to herself. Close to
 * `FoliageFade`'s own `MIN_ALPHA` (0.26), which is the value this game
 * already decided a faded-but-present thing looks like.
 */
const OVERHANG_GHOST_ALPHA = 0.24;

/**
 * Where up her body the overhang is asked whether it hides her — head, chest,
 * waist, the same three `check:statue-occlusion` has always used, and the
 * same three `check:hotel` raycasts. Her head clearing the deck while her
 * body does not is exactly the state QA reported ("only the pet's head / a
 * sliver of hat"), so any one of them being hidden is enough to fade.
 */
const OVERHANG_BODY_FRACTIONS = [1, 0.75, 0.5] as const;

/** How tall the player reads for occlusion. Matches `check:statue-occlusion`. */
const PLAYER_HEIGHT = 2.12;

/**
 * How high above her own floor a window's "Look out" zone may sit.
 *
 * The zone used to be pinned to the middle of the glass, which is fine for a
 * normal room and wrong for a grand one: the lobby's west windows are
 * 1.2–3.6 m of double-height glazing, so the midpoint came out at 2.4 m —
 * and every selection path in the game drops a zone further than
 * `ZONE_HEIGHT_TOLERANCE` (2.2 m) from the player's own `y`. The verb was
 * built, placed, and impossible to offer to a child standing on the floor, at
 * any spot in the room. 19 sampled spots along that wall gave nothing but
 * "🏨 Lobby".
 *
 * A window is looked out of by someone standing on the floor, so the zone
 * belongs at her height, not the glass's centre. Derived from the tolerance
 * rather than typed as a number, with room to spare for a damped `y` that
 * dips a little as she walks.
 */
const LOOK_ZONE_MAX_Y = ZONE_HEIGHT_TOLERANCE - 0.4;

/**
 * How much floor a fitted rug leaves between its own edge and a wall face.
 * Rug extents are derived from `layout.ts`'s `clearFloorAround` minus this —
 * never hand-sized against a wall a partition move could bring closer.
 */
const RUG_CLEARANCE = 0.15;

/**
 * How far the grand staircase is sunk below the lobby floor, so its top
 * tread's surface rides just under the deck plane the slab owns (probe 10's
 * one-owner rule) instead of coplanar with it. The gallery rail in
 * `dressMezzanine` drops by the same amount to keep butting the stair's
 * handrail, which eases level at `rise + railHeight` above the asset origin.
 */
const STAIR_SINK = -0.02;

/** How far a window's painted outside-glow spreads past the glass. */
const GLOW_MARGIN = 0.34;

/**
 * Narrowest pane worth building. A declared window clipped by a doorway down
 * to a slit is not a window; dropping it is tidier than drawing a sliver.
 */
const MIN_PANE_WIDTH = 0.6;

/**
 * How many beams come off a lit disco ball, and what they are like.
 *
 * Five, not twenty: they are real `SpotLight`s and the park's whole lighting
 * budget is fourteen point lights (ORDER-OF-WORK). Five sweeping cones is
 * already unmistakably a disco ball, and every one after that costs another
 * pass over every lit surface in the room for a beam nobody counts.
 *
 * The intensity is deliberately *below* the room's own warm fill
 * (`hotel/lighting.ts`'s 3.6): these are highlights sweeping over a lit room,
 * and a mirror ball bright enough to be the room's light source blows the pale
 * pastels of ART_DIRECTION §5 straight to white.
 */
const DISCO_BEAMS = 5;
const DISCO_INTENSITY = 2.6;
/** How far a beam carries. Comfortably the width of the lobby, and no further. */
const DISCO_REACH = 26;
/** Half-angle of one cone, radians. Narrow enough to read as a beam. */
const DISCO_CONE = 0.34;
/** The beams' colours — the park's own markers, so the lobby sparkles in the
 *  same five inks the rest of the game is drawn with. */
const DISCO_COLOURS: readonly number[] = [
  PALETTE.markerPink,
  PALETTE.markerSky,
  PALETTE.markerMint,
  PALETTE.markerLemon,
  PALETTE.markerLilac,
];

/**
 * Where reception stands, in the lobby's own local metres.
 *
 * Named because four things need it — the desk, the receptionist behind it, her
 * speech bubble above her, and the interact zone a child presses — and because
 * getting those four from two sources is a proven live bug: the desk moved to
 * the east bay while the zone kept the old literal, so the *"check in and get
 * your key!"* sign floated beside the staircase, ten metres from any desk
 * (Jim, live play, 7 Aug 2026; QA pinned the stale pair). Every consumer now
 * derives from these two numbers, and `check:hotel` probe 13 asserts the
 * zone's anchor really stands on something solid that is not a staircase.
 * **Exported** so that probe is the desk's own numbers, not a second literal
 * beside them — the exact class of bug this comment already tells the story
 * of, once.
 *
 * **In the entrance foyer now, not the stairs hall** (issue #270). Jim,
 * 17 August 2026, playing it: *"the reception desk is too far from where the
 * player enters."* The desk used to stand at local z −5.2 — beside the grand
 * staircase, 17.6 m from the door, on the far side of where {@link LOBBY_HALL_Z}
 * now draws the line between the two rooms — which is the exact "suggests
 * getting a key near the staircase" bug QA first found on 7 August, reopened
 * by the same spot. It now stands a few strides inside the front door, in the
 * east bay so nothing stands between it and the entrance, still facing the
 * doors the way a grand lobby seats its reception facing the promenade.
 *
 * **z carries `LOBBY_FOYER_GROWTH`** (17 Aug 2026, same day, issue #271's
 * paintings coming back): the front door moved that much further south when
 * the foyer grew, and "a few strides inside the front door" is a statement
 * about the desk's distance from the door, not from the room's own origin —
 * so the desk moves with the door it is a few strides from.
 *
 * **x dropped from 10.5 to 4.5, 18 August 2026** (QA on #280, portrait
 * phone): the fix above moved the desk 7 m closer to the door in a straight
 * line, but 10.5 m of that line was *sideways* and only 1.4 m was deeper into
 * the room — so on a 390×844 portrait screen, standing at the entry point,
 * the desk sat off the right edge of the frame entirely (`IsoCamera`
 * projects it to NDC x=1.53; the visible frustum is ±1). A child had to walk
 * ~5 m sideways, unprompted, before anything appeared. Verified
 * geometrically (no browser access) by projecting the desk and receptionist
 * through `IsoCamera` at the player's real teleport-in point
 * (`enterLobby`'s `LOBBY_FRONT_LANDING`): x=4.5 lands the whole desk footprint
 * (NDC x from 0.585 to 0.932) and the receptionist (NDC x=0.906) on-screen
 * — *technically*, per the same QA round that came back with real rendered
 * screenshots and found only ≈2 px of margin at x=4.5 (298→388 of 390 px),
 * the greeting bubble clipped off the right edge entirely, and the check-in
 * stand spot half behind the (short, see-through) near wall. See the round-3
 * entry below for the fix.
 *
 * **x=4.5→3.2, z carries `8.3` not `8.8`, 18 August 2026** (QA round 3 on
 * #280): the round-2 fix only moved the desk *sideways*; this one moves it
 * **north** too — deeper into the foyer, which {@link LOBBY_FOYER_GROWTH}
 * grew by 7 m for exactly this — so the same total displacement buys real
 * screen margin instead of 2 px of it. The two axes pull screen-x in
 * opposite, near-equal directions at this camera's fixed 45°/38° rig
 * (measured: ∂px/∂x ≈ +25.1 px/m, ∂px/∂z ≈ −25.1 px/m, at 390×844), so
 * "north and recentre together" is not two independent knobs — pushing z
 * north on its own makes the screen-x crowding *worse*, and only combining
 * it with a bigger x pull-in nets a leftward move at all.
 *
 * The room's own furniture bounds how far that combination can go: the
 * RiPika medallion (`STATUE_Z`, ring outer radius 2.3 m) and the doors→
 * medallion runner sit directly in the path a large north+recentre move
 * would take, so 3.2/8.3+GROWTH was the best point found inside the shared
 * foyer that cleared both by a real margin while still gaining screen room
 * — a genuine three-way trade-off against the screen, the statue and the
 * wall, not a single free lever.
 *
 * **Round 4, and a different kind of fix, 18 August 2026** (Jim, direct on
 * #280, superseding all three rounds above): *"still way too hidden. The
 * desk should be in a separate ROOM (like the split rooms in the bedroom)
 * and the lobby in the next room. The desk should be dead centre of this new
 * reception room prior to the main lobby."* Three rounds of nudging this
 * constant inside the one shared foyer never fixed the underlying problem —
 * the desk was always competing with the statue, the seating and the café
 * for the same frame, so any position that avoided one of them crowded
 * another. A genuinely separate room removes the competition structurally:
 * {@link LOBBY_HALFZ_BEFORE_RECEPTION} and {@link RECEPTION_ROOM_DEPTH}
 * (`layout.ts`) carve a new room, entered directly from the (moved) front
 * door, that holds nothing but the desk — so "dead centre" and "obviously
 * visible from the door" stop being in tension with each other for the
 * first time.
 *
 * **x = 0**: dead centre of the room's own `halfX` (13, unchanged) — also
 * the promenade axis every other doorway in this room sits on, so the desk
 * is square in the camera's own natural symmetric frame rather than pulling
 * screen-x toward one edge the way every off-axis value in rounds 1–3 did.
 * **z**: the room's own midpoint, `LOBBY_HALFZ_BEFORE_RECEPTION +
 * RECEPTION_ROOM_DEPTH / 2` — 4.5 m from both the new partition's doorway
 * and the front door, comfortably clear of both doorways' own
 * `DOORWAY_THROUGH_DEPTH + DOORWAY_CLEARANCE` (1.24 m) reach (`place.ts`).
 *
 * Verified geometrically (no browser access this session either — see the
 * HANDOFF/PR comment for the real `IsoCamera` NDC projection from the
 * player's true teleport-in point): the desk's whole footprint and the
 * receptionist project well inside the ±1 frustum at 390×844 portrait, with
 * wide margin on every edge — no round-4 trade-off was needed the way one
 * was in rounds 2/3, because being alone in a small room made the old
 * "sideways vs. deep vs. the statue" bind disappear rather than requiring a
 * better balance point within it.
 */
export const RECEPTION_X = 0;
export const RECEPTION_Z = LOBBY_HALFZ_BEFORE_RECEPTION + RECEPTION_ROOM_DEPTH / 2;
/** Half the desk's depth. */
const DESK_HALF_Z = 0.45;
/** The breakfast counter's middle, and half its depth. */
const BUFFET_Z = -7.4;
const BUFFET_HALF_Z = 0.47;

/** Where the receptionist herself stands: behind her own desk, north of it —
 *  i.e. further from the front door, so a child walks up to the counter
 *  rather than past her. */
const RECEPTIONIST_Z = RECEPTION_Z - 0.98;

/**
 * Seat height of a breakfast chair — the asset's own 0.42 m.
 *
 * The player's sit-down pose has always used this figure; a diner sits on the
 * same chairs, so it is named here rather than typed a second time three
 * hundred lines away from the first.
 */
const CHAIR_SEAT_Y = 0.42;

/**
 * **The lobby café's two tables**, room-local, and the spin that sets their
 * chairs — `dressLobby` stands them here, and `check:hotel` reads them. z
 * carries `LOBBY_FOYER_GROWTH` with the rest of the foyer.
 *
 * **Table A stands clear of the wall** (QA on PR #721, 17 Oct 2026). It stood
 * at x −10.2 with its chairs north and south, and between them and the west
 * wall that left a strip no walking child could leave: the north chair stood
 * 1.21 m short of the reception partition, against a child 1.24 m wide, and
 * the south one closer still to table B's. "Leave breakfast" put her in it on
 * `main`; this PR's put-down rule stopped that, and still QA hopped into it 3
 * times in 7 from the room, or walked off the table's north end into it, and
 * once in, no walk or hop got her out on a phone. So the table is half a metre
 * further from the wall and turned like table B, chairs east and west: the
 * strip behind it is 1.68 m wide all along, and opens north of the table onto
 * a 1.95 m channel to the room — floor she walks out of, not a pocket.
 * `check:hotel` probe 33 attacks every pocket in the hotel to hold that.
 */
export const CAFE_TABLE_A = { x: -9.7, z: 9.6 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT, spin: 1.35 } as const;
export const CAFE_TABLE_B = { x: -10.3, z: 7.7 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT, spin: 1.35 } as const;

/**
 * **Where each of the hotel's doors lands her**, room-local — the one owner of
 * each, read by the door that puts her there and by {@link Hotel.openArea},
 * which names them as points of the room's open area (the lift's own is
 * `HotelLift.landing`):
 *
 * - the suite's corridor door, walking in: just inside, facing down the hall;
 * - the corridor's suite door, walking out of the suite: just outside it;
 * - the lobby's front door, walking in from the park: just inside, facing the
 *   statue.
 */
const SUITE_DOOR_LANDING = { x: -SUITE.halfX + 1.6, z: 0, facing: Math.PI / 2 } as const;
const CORRIDOR_SUITE_LANDING = { x: CORRIDOR.halfX - 1.6, z: 0, facing: -Math.PI / 2 } as const;
const LOBBY_FRONT_LANDING = { x: 0, z: LOBBY.halfZ - 2.2, facing: Math.PI } as const;

/**
 * The chair `/hotel-cafe` sits her at: the lobby café's middle chair, the one
 * "Leave breakfast" used to strand her behind (Jim, 17 Oct 2026).
 */
const CAFE_LINK_CHAIR = 'lobby-a-1';

/** What a child sat at breakfast is wearing. The park's own marker set. */
const DINER_OUTFITS: readonly number[] = [
  PALETTE.markerSky,
  PALETTE.markerMint,
  PALETTE.markerLemon,
  PALETTE.flowerRed,
  PALETTE.blossomPink,
];
const DINER_HAIRS: readonly number[] = [ART.kidHair, ART.kidHairBlonde, PALETTE.bark];
/**
 * Hair a diner may wear. **No ponytail**, for exactly the reason
 * `HotelGuests.ts` gives: those styles carry a world-space simulated chain
 * that wants driving every frame, and a child who never moves is not worth a
 * second thing that can visibly go wrong.
 */
const DINER_HAIR_STYLES = ['bunches', 'bob', 'short', 'bowl'] as const;

/** How far a seated child rocks over her cereal, radians, and how fast. */
const DINER_BOB = 0.055;
/** Her arms, resting. */
const DINER_ARMS = 0.25;
/** Between one bowl and the next, seconds. */
const DINER_REST = 3;
const DINER_BOB_RATE = 1.6;

/** Seen from the front, a little to one side: a person, a door. */
const FACE_ON_VIEW = { yaw: 0.3, pitch: 0.08 } as const;

/** A chip's picture of a breakfast: the very bowl she is served (`ui/thingIcon.ts`). */
function breakfastThing(kind: BreakfastKind): ModelThing {
  return { kind: 'model', id: `hotel:breakfast:${kind}`, body: HOTEL_SHARED_GLB, build: () => HOTEL_SHARED_GLB.loaded && createBreakfastBowl(HOTEL_SHARED_GLB.loaded, kind), view: { yaw: 0.4, pitch: 0.55 } };
}

/** The three breakfasts, exactly as Eleri listed them. */
const BREAKFASTS: readonly { kind: BreakfastKind; label: string; glyph: IconName; thing: ModelThing }[] = [
  { kind: 'cheerios', label: 'Heart cheerios', glyph: 'bowl', thing: breakfastThing('cheerios') },
  { kind: 'shreddies', label: 'Shreddies', glyph: 'bowl', thing: breakfastThing('shreddies') },
  { kind: 'yoghurt', label: 'Yoghurt + honey', glyph: 'bowl', thing: breakfastThing('yoghurt') },
];

/**
 * The two things the hotel needs from the rest of the game that are not
 * geometry.
 *
 * Both are accessors rather than values, and deliberately: the hotel is built
 * in `World`'s constructor, which is *before* `DayNight` exists, so a clock
 * read eagerly would be a clock read once at dawn and never again. A closure
 * costs nothing and cannot be got wrong.
 */
/**
 * What the interior shares with `Hotel`, the part of the hotel that is in the
 * boot: the scene root it builds into, the change-of-space dance and the lift
 * (one each for both halves), the receptionist's bubble (in the park's label
 * manager from boot), and where the solver stood the tower.
 */
export interface HotelShared {
  readonly hotelRoot: Group;
  /** Who is in the hotel, child by child: `Hotel`'s, which has the front door. */
  readonly occupancy: Occupancy;
  readonly lift: HotelLift;
  readonly receptionBubble: SpeechBubble;
  readonly facade: {
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly towerHeight: number;
  };
  /** Where the front door puts her on the way out — `Hotel.wayOut`, the one owner. */
  readonly wayOut: () => WayOut;
  /** Every child in the park, as it is when the rooms are built: each child's pets get little beds. */
  readonly players?: ParkPlayers | null;
}

export interface HotelDeps {
  /** For sizing the receptionist's speech bubble on screen. */
  readonly camera: IsoCamera;
  /** The park clock, 0..1 through a day — `DayNight.timeOfDay`. */
  clock(): number;
}

/**
 * Proves the lobby's declared plan against the staircase asset's own exports,
 * at build time, before anything is placed.
 *
 * `layout.ts` is a leaf data module and cannot import the asset (it would drag
 * the GLB decode into every script that reads a room rectangle), so its
 * numbers are written as data — and six numbers kept in step by two files'
 * comments is this repo's most reliable bug. The artist's handoff asked for
 * exactly this mechanism by name. Throws, because a lobby built around the
 * wrong staircase is not a lobby with a cosmetic problem: the walk surfaces,
 * colliders and nav connectors are all derived from the plan, and every one
 * of them would be describing a flight that is not there.
 */
function assertStairMatches(room: HotelRoom, plan: Mezzanine): void {
  const problems: string[] = [];
  const expect = (what: string, got: number, want: number, eps = 0.005): void => {
    if (Math.abs(got - want) > eps) {
      problems.push(`${what} is ${got.toFixed(3)} but the asset says ${want.toFixed(3)}`);
    }
  };

  expect('the landing height', plan.landing.height, LANDING_HEIGHT);
  expect('the gallery height', plan.height, STAIR_RISE);
  expect("the straight flight's rise", plan.straight.rise, STRAIGHT_RISE);
  expect("the straight flight's walk width", plan.straight.walkWidth, STRAIGHT_WALK_WIDTH);
  expect("the straight flight's run", plan.straight.frontZ - plan.maxZ, STRAIGHT_RUN);
  expect("the straight flight's tread count", plan.straight.treads, STRAIGHT_TREADS, 0);

  if (plan.stairs.length !== 2) {
    problems.push(`the plan declares ${plan.stairs.length} curved flights — the composition is two`);
  }
  for (const stair of plan.stairs) {
    expect('a curve inner radius', stair.innerRadius, STAIR_INNER_RADIUS);
    expect('a curve outer radius', stair.outerRadius, STAIR_OUTER_RADIUS);
    expect('a curve tread count', stair.treads, STAIR_TREADS, 0);
    expect('a curve sweep', Math.abs(stair.toAngle - stair.fromAngle), STAIR_SWEEP);
    // C = STAIR_RAIL_RADIUS + n·BRIDGE_RAIL_TILE/2 for whole n, so the run
    // between the two top newels — the landing's front balustrade — is a
    // whole number of tiles, which is the one thing the tile cannot fake.
    const tiles = ((Math.abs(stair.centreX) - STAIR_RAIL_RADIUS) * 2) / BRIDGE_RAIL_TILE;
    if (Math.abs(tiles - Math.round(tiles)) > 0.02) {
      problems.push(
        `a curve centre at |x| = ${Math.abs(stair.centreX).toFixed(2)} puts ` +
          `${tiles.toFixed(2)} balustrade tiles between the top newels — it must be whole`,
      );
    }
    // The landing laps the inner strings by the designed bite and no more.
    expect('the landing half-width', plan.landing.maxX, Math.abs(stair.centreX) - STAIR_INNER_RADIUS, 0.02);
  }

  if (plan.landing.slab < LANDING_SLAB_MIN - 1e-6 || plan.landing.slab > LANDING_SLAB_MAX + 1e-6) {
    problems.push(
      `the landing slab is ${plan.landing.slab.toFixed(2)} m thick, outside the asset's ` +
        `${LANDING_SLAB_MIN.toFixed(2)}–${LANDING_SLAB_MAX.toFixed(2)} m — past the maximum the ` +
        `arch stops clearing a child in a party hat, which silently undoes Jim's ruling`,
    );
  }
  if (room.wallHeight < LOBBY_MIN_WALL_HEIGHT) {
    problems.push(
      `the lobby's far walls are ${room.wallHeight.toFixed(2)} m against the asset's minimum ` +
        `${LOBBY_MIN_WALL_HEIGHT.toFixed(2)} — a child on the gallery has no air over her head`,
    );
  }

  if (problems.length > 0) {
    throw new Error(
      `the lobby plan and the staircase asset disagree — layout.ts must follow ` +
        `art/models/hotelAssets.ts (the arrow turned round on 8 Aug 2026):\n  ` +
        problems.join('\n  '),
    );
  }
}

/** For a mouse ({@link InteractZone.outline}). */
function outlineOf(object: Object3D | null): readonly HighlightTarget[] {
  return object ? [highlightObject(object)] : [];
}

interface Chair {
  readonly model: Object3D;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
  readonly room: HotelRoom;
  readonly id: string;
  /**
   * True once a guest has sat down in it — see {@link Hotel.seatGuests}.
   *
   * A chair with somebody in it offers the player no zone at all, which is the
   * whole mechanism: the alternative (a zone that appears and then refuses)
   * teaches a six-year-old that chips sometimes lie. It is a `let` on purpose,
   * because the chairs are built before the diners are dealt out and the
   * alternative is a second list of chair ids to keep in step with this one.
   */
  taken: boolean;
}

interface Bed {
  readonly model: Object3D;
  readonly x: number;
  readonly z: number;
  readonly id: string;
  /** The tucked-over blanket, hidden until {@link Hotel.nap} shows it. */
  readonly blanket: Group;
  /**
   * Which of {@link SUITE_BED_SPOTS}' three bedrooms this bed stands in —
   * `nap` reads it straight off the bed she pressed Sleep on, so it knows
   * which of {@link petBedRoster}'s rows is the one she can actually see.
   */
  readonly bedIndex: number;
}

/**
 * One pet bed, as **furniture** — see {@link Hotel.ownedCompanions} for `uid`.
 *
 * There is deliberately no pet in here. This class used to build a second
 * animal per bed and cut it into view at bedtime while the parade hid the real
 * one; two bodies for one pet is what Jim watched fall apart on 23 Aug 2026
 * (*"phases in and out of existence … morphs into a totally different pet"*),
 * and the fix was to delete the second body rather than to synchronise it. A
 * pet bed is now a bed: the animal that sleeps in it is the one out of the
 * parade, and `entities/parade/ParadeMember.ts` owns it from the line all the
 * way onto the cushion and back.
 */
interface PetBedEntry {
  readonly x: number;
  readonly z: number;
  /** Which of {@link SUITE_BED_SPOTS}' bedrooms this bed stands in — see {@link Bed.bedIndex}. */
  readonly bedIndex: number;
  /**
   * The owned pet this bed belongs to, by parade uid — `null` for the "she
   * owns nothing yet" fallback bed, which has no real inventory entry and so
   * nothing for {@link PetParadeLink.sendPetToBed} to find. That bed stays
   * empty furniture, which is what an unearned pet bed honestly is.
   */
  readonly uid: string | null;
  /** Whose pet that is: 0 is player one. A bed is made for every child's pets who is playing when the rooms are built. */
  readonly owner: number;
  /**
   * The other child's pet that is in it, or on its way: a child who is not
   * player one sends her pets to whichever beds are free
   * ({@link HotelInterior.sendHerPetsToBed}).
   */
  guest: { readonly parade: PetParadeLink; readonly uid: string } | null;
  /**
   * This bed, in world metres, built once — see {@link PetBedSpot}.
   *
   * Once, and kept, because it is also this bed's **identity**: a pet owns at
   * most one bed at a time, so `petBedPhase(uid, spot)` can answer "is this
   * pet in *this* bed" by comparing the object it was handed, rather than by
   * comparing coordinates and hoping. She owns one bunny and it has a bed in
   * each of the three bedrooms; only the one she is sleeping beside may say
   * it has a bunny in it.
   */
  readonly spot: PetBedSpot;
}

/**
 * One pet bed, in **world metres**, as the parade needs it — where the pet
 * stands to get in, and where it lies once it is in.
 *
 * The two spots are one object rather than two calls because they are one
 * decision: the run-up spot only makes sense as "the clear floor beside *this*
 * cushion". `cushionTop` is the bed asset's own `PET_BED_CUSHION_TOP`, passed
 * along rather than restated, so the height a pet rests at is the height the
 * artist authored the cushion at.
 */
export interface PetBedSpot {
  /** Clear floor beside the bed: where a pet walks to before climbing in. */
  readonly runUpX: number;
  readonly runUpY: number;
  readonly runUpZ: number;
  /** The middle of the cushion, in plan. */
  readonly cushionX: number;
  readonly cushionZ: number;
  /** Top of the cushion — a sleeping pet's lowest point rests exactly here. */
  readonly cushionTop: number;
}

/**
 * The seam onto the parade of cute things — see `entities/parade/Parade.ts`,
 * which is the one real implementer. Set by `Game`, the one place that already
 * holds both a `Parade` and this `Hotel`.
 *
 * Kept as small as the three calls that use it. A type-only import of `Parade`
 * here would be free of any runtime cost or cycle risk either way, but this
 * file does not need the concrete class.
 *
 * **This interface is the whole of what a pet's nap needs from the parade,
 * and the parade is the whole of what owns a pet's body.** The hotel says
 * *there is a bed here, and it is yours*; the parade walks the pet to it,
 * gets it in and holds it there. Nothing crosses back the other way — no
 * callback, no hand-off, no second model to keep in step — which is what
 * makes a flicker or a swapped animal impossible rather than merely fixed.
 */
export interface PetParadeLink extends PetWardrobeParade {
  /**
   * Sends the pet with this uid to `bed`. Returns `false`, and starts
   * nothing, when that uid is not a live pet in the line right now — on her shelf,
   * carried in her hands, or a bed built before she owned a matching pet at
   * all — in which case the bed simply stays the empty furniture it already
   * was.
   */
  sendPetToBed(uid: string, bed: PetBedSpot): boolean;
  /**
   * The nap is over, or ended early: this pet stands back up and rejoins the
   * line. Safe to call for a uid that was never sent to bed.
   */
  wakePetFromBed(uid: string): void;
  /**
   * How far through its bedtime routine this pet is **in this particular
   * bed** — `'asleep'` is the only answer that means *in bed and settled*.
   * `null` when it is not going to bed at all, or is going to a different
   * one of its own beds (every pet has one in each of the three bedrooms).
   */
  petBedPhase(uid: string, bed: PetBedSpot): 'walking' | 'climbing' | 'asleep' | null;
  /** Her pets to these places, in line order — the telly's row (`SuiteTv`). Returns how many went. */
  sendPetsToTable(places: readonly PetTablePlace[]): number;
  /** Each of her line's solid radius, in line order: what the telly's row is spaced by. */
  petBodyRadii(): readonly number[];
  /** Everybody back into the line. Safe when nobody was sent. */
  callPetsBackFromTable(): void;
  /** The ones at their places react: `'big'` a hop no higher than `hopHeight`, `'small'` a happy face. */
  cheerPetsAtPlaces(kind: 'big' | 'small', hopHeight: number): number;
}

/**
 * One floor's bathroom — issue #272: *"every floor needs a bathroom with a
 * toilet, reusing the castle's toilet code."* Everything behavioural is the
 * shared `routine` (`building/Toilets.ts`'s `ToiletRoutine`, the castle's
 * own); this is just the geometry a particular room's copy of it stands in —
 * see {@link Hotel.buildBathroomFixtures}, the one place that ties the two
 * together, and {@link Hotel.bathrooms} for where every floor's one lives.
 */
interface Bathroom {
  readonly routine: ToiletRoutine;
  readonly pan: Object3D;
  /** The room-local rectangle the privacy roof covers and the roof-approach
   *  test ({@link Hotel.bathroomOccupied}) is measured against. */
  readonly rect: ClearRect;
  readonly panX: number;
  readonly panZ: number;
  readonly basinX: number;
  readonly basinZ: number;
  /** Where the "Use" chip walks her to before it presses — always just
   *  outside the pan, on the nook's own open (doorless) side. */
  readonly standX: number;
  readonly standZ: number;
  /** How far the "Use" zone's pick area reaches. See {@link Hotel.buildBathroomFixtures}. */
  readonly pickRadius: number;
}

/** What `Hotel.hangOnWalls` puts on the two walls the camera can see. */
interface WallPlan {
  /** Sconce x positions on the north (−Z) wall. */
  readonly north?: readonly number[];
  /** Sconce z positions on the west (−X) wall. */
  readonly west?: readonly number[];
  readonly pictures?: readonly {
    readonly wall: 'north' | 'west';
    /** x on the north wall, z on the west wall. */
    readonly along: number;
    readonly width: number;
    readonly height: number;
    readonly seed: number;
  }[];
}

/**
 * **The Land Hotel** — Eleri's hotel (issue #236), close to the castle.
 *
 * Two places, like the castle: a crystal tower stands in the park (generator-
 * placed, `near: 'building'` in the manifest), and walking through its door
 * takes you somewhere else entirely. Unlike the castle — and per Jim's
 * ruling — every room is **its own disjoint space** at its own far origin
 * (`hotel/layout.ts`): lobby, breakfast room, floor-50 corridor, and the
 * suite behind the door that says "yours". The lift between them is the
 * first *portal* lift (Decision 3's shape, `HotelLift`), and the doors are
 * portals too. Nothing pretends the inside fits the outside.
 *
 * All the hotel's new art is Blender-authored (`art/blend/hotel_build.py`,
 * Jim's ruling; the Opus artist's handoff is HANDOFF-hotel-art.md). The
 * statues are deliberately NOT new art: the lobby's giant RiPika is the
 * fountain's own `createRipikaStatue` and the corridor pets are the live
 * `createPet` models — a second RiPika is a statue that goes stale
 * (`ripikaStatue.ts`'s own lesson).
 */
/**
 * The pets with a statue in the top corridor. Six is all the wall holds
 * between its doorways (see `dressCorridor`), so the axolotl, the seventh, has
 * none.
 */
export const STATUE_KINDS: readonly PetKind[] = PET_KINDS.filter((kind) => kind !== 'axolotl');

/**
 * **A room's floor plate, west to east, local metres** — the one owner of how far it runs: 0.6 m past every wall,
 * and stopped short of a lift alcove (see {@link HotelInterior.buildRoomShell}). The room's ceiling covers it.
 */
function floorPlateX(room: HotelRoom): { westEdge: number; eastEdge: number } {
  return { westEdge: room.liftZ !== null ? -room.halfX + 0.2 : -room.halfX - 0.6, eastEdge: room.halfX + 0.6 };
}

export class HotelInterior {
  /** Everything in the hotel's own spaces — `Hotel`'s, which is in the scene from boot. Invisible until entered. */
  readonly hotelRoot: Group;

  private readonly lift: HotelLift;
  /**
   * **Who is in the hotel, child by child** (`world/occupancy.ts`), shared
   * with `Hotel`, whose front door lets each in. Player one is the first, and
   * everything here that says `player`, `inside` or `spaces` with no visitor
   * named means hers: the lift, the desk, the chairs, the beds, the telly,
   * the wardrobes, the windows and the pictures are still player one's.
   */
  private readonly occupancy: Occupancy;
  /** Player one, once the hotel has her. */
  private get player(): Player | null {
    return this.occupancy.first?.player ?? null;
  }
  /** Player one is in one of the hotel's rooms. */
  private get inside(): boolean {
    return this.occupancy.first?.inside ?? false;
  }
  private set inside(inside: boolean) {
    const first = this.occupancy.first;
    if (first) first.inside = inside;
  }
  /**
   * The change-of-space dance, shared with the castle and owned by neither.
   * See `world/SpaceManager.ts`. **Player one's**: each child has her own
   * (`Visitor.spaces`), one for the front door and every door inside.
   */
  private get spaces(): SpaceManager {
    const first = this.occupancy.first;
    if (!first) throw new Error('HotelInterior.spaces: no player yet (attachPlayer first)');
    return first.spaces;
  }
  /** The room each child is in this frame, by `Visitor.index`: null for one who is not inside. See {@link animate}. */
  private readonly roomsNow: (HotelRoom | null)[] = [];

  /**
   * The lobby's gallery-and-landing mass, and the fader that ghosts it.
   *
   * **The headline feature led somewhere a six-year-old could not see
   * herself.** Walking under the arch or anywhere in the colonnade, QA found
   * only her pet's head and a sliver of hat showing: the deck is 4.8 m deep
   * and 26 m wide at 5.44 m, and at the camera's 38° that hid roughly the
   * northern 10 m of a 24.8 m room. Nothing in the hotel had ever faded —
   * `FloorFader` was the castle's, and `FoliageFade` explicitly reasons that
   * the building interior is a separate space that can never occlude anyone.
   *
   * So the castle's fader does the work, with one number added to it: the
   * castle hides a storey outright, this one ghosts, because the gallery is
   * the thing the room is *for* and a child should still see it overhead
   * while she can see herself through it.
   */
  private lobbyOverhang: Group | null = null;
  private readonly overhangFader = new FloorFader(OVERHANG_GHOST_ALPHA);
  private overhangRegistered = false;

  private readonly statue: RipikaStatueHandle;
  private readonly discoBalls: { spin: Group }[] = [];
  /**
   * The lit ball's beams, and the room they belong to. Kept so the frame can
   * switch them off the moment she is anywhere else — see {@link hangDiscoBall}.
   */
  private readonly discoLights: { room: HotelRoom; lights: readonly Object3D[] }[] = [];
  /** The glints and motes, stepped only while their own room is the one she is in. */
  private readonly sparkles: { room: HotelRoom; sparkle: DiscoSparkle }[] = [];
  private readonly keepers: KeeperHandle[] = [];
  /** Where each of them looks. */
  readonly keeperFaces: KeeperFace[] = [];
  private readonly chairs: Chair[] = [];
  private readonly beds: Bed[] = [];
  /**
   * The one way a prop gets put down in this hotel — see `place.ts`. It is
   * what makes a prop solid *and* what tells the guests to walk round it, from
   * a single description of its footprint.
   */
  private readonly props: HotelProps;
  /**
   * Every prop's footprint disc, in its room's own local metres — the same list
   * the guests walk round.
   *
   * Exposed for `check:hotel`'s probe 31, which floods each room's floor asking
   * what a child can reach. A solid prop covers the floor under it, so the
   * lattice reads the floor under a sofa or a bed as taken and the flood
   * correctly reports it as cut off. That is
   * the *right* answer — an interior a body can never get into is exactly what
   * this repo wants — but it is not "floor a child can see and cannot walk to",
   * which is what the probe exists to find. This list is how it tells the two
   * apart, rather than by a size threshold that would eventually be tuned until
   * it hid a real one.
   */
  get propKeepOuts(): readonly RoomKeepOut[] {
    return this.props.roomKeepOuts;
  }

  /** Every physics solid a prop here was made as, by what it says it is — so a check can take one away and watch its clause go red. */
  get propSolids(): HotelProps['solids'] {
    return this.props.solids;
  }

  /** The locked suite door's solid while it is locked; `null` once the key has turned. */
  get suiteDoorSolid(): Solid | null {
    return this.suiteLockSolid;
  }
  /** The guests, handed to `NpcSystem` — see {@link residents}. */
  private readonly guests: readonly ResidentSpec[];
  /** The person behind the desk, who does the talking. See {@link checkIn}. */
  private receptionDesk: Object3D | null = null;
  private receptionist: KeeperHandle | null = null;
  /**
   * Her script answers a press at the desk ("Check in here!", "Say hello!"),
   * so it is that zone's `actionFeedback`: while she talks, the desk's chip is
   * put away rather than drawn over her words (`ui/LabelManager.ts`, rule 1).
   */
  private readonly receptionBubble: SpeechBubble;
  /** The lines still to say, and how long the current one has left. */
  private speech: { lines: readonly string[]; index: number; timer: number; cheerAt: number } | null =
    null;
  /** Guests sat at tables, bobbing over their breakfast. See {@link seatGuests}. */
  private readonly diners: { model: CharacterModel; phase: number; eating: Eating; kind: BreakfastKind; bowl: Breakfast; rest: number; face: Expression }[] = [];
  /**
   * One small bed per pet the player owns, **in each of the three bedrooms**
   * — see {@link dressPetBeds}. Kept so {@link nap} (and its own end) can
   * send every pet in the room she is actually sleeping in to bed, and turn
   * them all back out together — issue #275.
   *
   * These are beds, not pets: nothing in this class builds, poses, hides or
   * moves an animal any more. A bed is **empty furniture** until she naps
   * (Jim, 21 Aug 2026: *"walking into the room, a pet bed already has a
   * sleeping pet in it"*) and it is empty furniture again afterwards; what
   * fills it in between is her own pet, walking out of the parade under
   * `ParadeMember`'s own steam. See {@link sendPetsToBed}.
   */
  private readonly petBedRoster: PetBedEntry[] = [];
  /**
   * Every floor's bathroom (issue #272), keyed by the room it stands in.
   * Five rooms, five entries — the suite's own (`dressBathroom`, unchanged
   * from 8 Aug 2026: four walls it already had) and one new nook per other
   * floor (`dressLobby`, `dressBreakfast`, `dressGarden`, `dressOcean`), all
   * built by the one shared {@link buildBathroomFixtures}. Nothing here is a
   * second copy of the castle's toilet: the fittings (`buildPan`,
   * `buildBasin`, `buildPrivacyRoof`) and the flush-wash-roof behaviour
   * (`ToiletRoutine`) are `building/Toilets.ts`'s own, imported rather than
   * re-implemented — only the room geometry each one stands in differs.
   *
   * `CORRIDOR` (Floor 50) is deliberately not a sixth entry — see
   * `dressCorridor`'s own note on why there is no honest rectangle left for
   * one there, and why the suite's own bathroom, one door away on the same
   * lift button, is what that floor offers instead.
   */
  private readonly bathrooms = new Map<HotelRoom, Bathroom>();

  /**
   * The parade of cute things — the one place a pet's body lives, and so the
   * only way a pet bed ever gets a pet in it. See {@link PetParadeLink}.
   * `null` until `Game` wires it up, and in a headless build that never made
   * a parade, in which case every pet bed simply stays empty furniture.
   */
  petParade: PetParadeLink | null = null;

  // -------------------------------------------------- the camera moments
  /**
   * **Each child's own stay** (`stay.ts`), by her `Visitor.index`: her seat
   * at breakfast, her nap, her camera moment (`hotel/cinematic.ts`: her
   * cereal, a painting, a window), her lift. Player one's is made with the
   * hotel; another child's the first time she does something in here.
   */
  private readonly stays: Stay[] = [];
  /** Player one's stay: what everything that names no child means. */
  private get mine(): Stay {
    return this.stays[0]!;
  }
  /** Every child in the park, once `World` has said (`Hotel.attachPlayers`): whose store, pets, controls and screen a stay's are. */
  players: ParkPlayers | null = null;
  /**
   * Set by `Game`; the seam that hands a camera to `Game.cameraOverride`:
   * player one's moment, with one player. With two, each child's moment has
   * her own picture through her own screen (`ActorScreen.claimCamera`).
   */
  onCinematic: ((camera: PerspectiveCamera | null) => void) | null = null;
  /**
   * Set by `Game`: she has just walked into her wardrobe — open her clothes
   * (`Game.openWardrobe`). See {@link checkWardrobe}. Player one's.
   */
  onWardrobe: (() => void) | null = null;
  /** The same for a child who is not player one, who is handed over: nothing opens her clothes until something is set here. */
  onWardrobeOf: ((by: Actor) => void) | null = null;
  /** The lounge's big telly and its sofa — `tv/SuiteTv.ts`. Built with the suite. */
  private suiteTv: SuiteTv | null = null;
  /** Every painted picture in the hotel, as something to walk up to and look at. */
  private readonly artworks: {
    readonly id: string;
    readonly art: number;
    /** Where it hangs, and the way it faces — world metres. */
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly normalX: number;
    readonly normalZ: number;
    readonly room: HotelRoom;
    /** The picture on the wall — what its chip is a picture of. */
    readonly painting: Object3D;
  }[] = [];
  /** Seconds of "that door is not yours yet" left to run. See {@link refuseSuite}. */
  private refusing = 0;
  /**
   * **The real lock on the suite door** (#891): the drawn "yours" door
   * itself, solid until the key turns and then the doorway she steps through
   * — it never swings, the portal takes her. Narrower than the gap by 0.37 m
   * a side, under her 1.24 m, so it closes the doorway, and its face stops her
   * inside the refusal band (`suite-door`). The lock lived only in
   * {@link checkDoorways} once, as a trigger — and a trigger is not a wall: a
   * second push walked clean through the open gap and off the floor slab into
   * the void (Jim, live play, 7 Aug 2026). Taken away in {@link update} the
   * moment `hasHotelKey()` flips, wherever the key came from — check-in
   * downstairs or a restored save — so nothing that grants the key needs to
   * know a door is solid.
   */
  private suiteLockSolid: Solid | null = null;
  /** Every lift alcove, one per room the lift serves. See {@link fitLiftAlcove}. */
  private readonly alcoves: {
    readonly room: HotelRoom;
    readonly alcove: LiftAlcove;
  }[] = [];
  /** The lobby's sliding doors — see {@link fitInnerDoors}. The tower's own pair is `Hotel`'s. */
  private innerDoors: SlidingDoorsHandle | null = null;
  private innerOpen = 0;
  /** Seconds of check-in celebration left to run. See {@link checkIn}. */
  private cheer = 0;
  /** The rainbow ring's six bands, which flash when you are given your key. */
  private readonly cheerLights: MeshToonMaterial[] = [];
  /** The star over the "yours" door — it lights up once the suite is yours. */
  private yoursStar: Mesh | null = null;
  /** The door that says "yours" — what the corridor's door chip is a picture of. */
  private yoursDoor: Object3D | null = null;
  /**
   * Whether a nap is in progress. **Not a countdown any more** — issue #279's
   * follow-up, Jim 24 Aug 2026: *"make them stay in the bed until the player
   * gets them out (no timer to wake them up)."* A nap now runs for as long as
   * she likes; the only way out is {@link wakeNap}, called from her own
   * input (a tap, a click, or the `jump` action) rather than from time
   * passing. See {@link nap}'s doc comment for the whole feature.
   */
  private get napping(): boolean {
    return this.mine.napping;
  }
  /**
   * How dimmed the hotel's own light rig is right now, 0 (wide awake) to 1
   * (fully settled into a nap) — {@link update} eases this toward
   * `this.napping ? 1 : 0` every frame and hands it straight to
   * {@link lighting}'s own `setNapDim`, so the room dims in and lifts back
   * out over {@link NAP_FADE_SECONDS} rather than snapping with the wake.
   * See {@link nap}'s doc comment for the whole feature.
   */
  private napDim = 0;
  /**
   * One rising, fading "Z" per glyph, grouped by who it floats off —
   * the player (read fresh every frame, since she can nap in any of the
   * suite's three beds) and every pet bed in {@link petBedRoster} (fixed at
   * construction, since a pet bed never moves). See {@link buildNapGlyphs}
   * and {@link updateNapGlyphs}.
   */
  private readonly napGlyphSleepers: {
    readonly anchor: () => { readonly x: number; readonly y: number; readonly z: number } | null;
    readonly glyphs: readonly { readonly mesh: Mesh; readonly phase: number }[];
  }[] = [];

  /** The tower's measured height, for a window's proportional vantage. */
  private readonly towerHeight: number;
  /** `Hotel.wayOut` — where the front door puts her on the way out. */
  private readonly wayOut: () => WayOut;
  private readonly facadeX: number;
  private readonly facadeZ: number;

  /** The physics world every solid here is built in, and asked about (#891). */
  private readonly physics: Physics;
  private readonly controls: InteriorControls;
  /** Only for the stair's declared ways between levels — `NavGrid`'s route data, not a floor. */
  private readonly connectors: LevelConnectors;
  private readonly deps: HotelDeps;
  /** The hotel's own light rig — kept as a field so a nap can dim it. */
  private readonly lighting: HotelLighting;

  private readonly frames: DoorFrameKit;
  private readonly kit: HotelKit;

  constructor(
    physics: Physics,
    controls: InteriorControls,
    connectors: LevelConnectors,
    deps: HotelDeps,
    shared: HotelShared,
    frames: DoorFrameKit,
    kit: HotelKit,
  ) {
    this.frames = frames;
    this.kit = kit;
    // The inside kit's parts join `hotelAssets.ts`'s table before any piece
    // of furniture is built — see `hotelInsideKit.ts`.
    loadHotelInsideKit();
    this.physics = physics;
    this.controls = controls;
    this.occupancy = shared.occupancy;
    this.connectors = connectors;
    this.deps = deps;
    this.hotelRoot = shared.hotelRoot;
    this.receptionBubble = shared.receptionBubble;
    this.lift = shared.lift;
    this.facadeX = shared.facade.x;
    this.facadeZ = shared.facade.z;
    this.towerHeight = shared.facade.towerHeight;
    this.wayOut = shared.wayOut;
    this.players = shared.players ?? null;

    // ------------------------------------------------------------ the rooms
    // Its own constant warm light, because `World` now tells `DayNight` the
    // player is indoors in here and the sky's own lights switch off — see
    // `hotel/lighting.ts`. Inside `hotelRoot`, so it costs nothing at all
    // while she is out in the park. Kept as a field, not a throwaway local,
    // so `update` can dim it for a nap — see `napDim`.
    this.lighting = new HotelLighting();
    this.hotelRoot.add(this.lighting.group);

    this.props = new HotelProps(this.physics);
    for (const room of ROOMS) this.buildRoomShell(room);
    this.statue = this.dressLobby();
    this.dressBreakfast();
    this.dressGarden();
    this.dressOcean();
    this.dressCorridor();
    this.dressSuite();
    // After `dressSuite`, which is what fills in `petBedRoster` — building
    // this first would hand it an empty roster and no pet would ever grow
    // a sleep glyph. See `buildNapGlyphs`'s own doc comment.
    this.buildNapGlyphs();
    // Every solid prop just placed by the `dress*` calls above has already
    // been checked against its room's doorways as it went down
    // (`HotelProps.footprint`); this is where any violation collected along
    // the way actually throws — once, with every offender named, rather than
    // shipping a sofa nobody can walk past.
    this.props.assertDoorwaysClear();
    // **Every room has a ceiling** (Jim, 10 Dec 2026): not drawn, from `ceilings.ts`, over the room's whole floor plate and its lift alcove.
    for (const room of ROOMS) this.addRoomCeiling(room);
    // After every table exists, because it picks its chairs out of the list
    // those tables filled in — see `seatGuests`.
    this.seatGuests();
    // After the lobby's shell exists, because the inner pair hangs in it.
    this.fitInnerDoors();

    // ----------------------------------------------------------- the guests
    // Built last, on purpose: it takes the keep-out list every `dress*` method
    // above filled in as it put its furniture down, so nobody strolls through
    // a sofa. Building it earlier would hand it an empty list, and the failure
    // would be silent — which is why it is here rather than beside them.
    //
    // Parented to `hotelRoot` rather than to a room's shell: an `NpcCharacter`
    // writes **world** positions onto its model's root, and `hotelRoot` is the
    // only node here with an identity transform. It is also what hides them
    // with the hotel.
    this.guests = hotelResidents(this.hotelRoot, this.props.roomKeepOuts);

    // -------------------------------------------------- the camera moments
    this.stays.push(new Stay(0, new HotelCinematic(deps.camera), this.lift));
  }

  // ------------------------------------------------------ whose it is

  /**
   * The stay of the child `visitor` is, made the first time it is asked for.
   * A child who is not player one has a lift and a camera moment of her own.
   */
  private stayOf(visitor: Visitor): Stay {
    const had = this.stays[visitor.index];
    if (had) return had;
    const actor = this.players?.of(visitor.player) ?? null;
    const lift = new HotelLift({
      currentRoom: () => (visitor.inside ? this.roomOf(visitor.player) : null),
      atLiftDoors: (player) => this.atLiftDoors(player),
      travelTo: (room, arrived) => this.travelTo(room, arrived, visitor),
      cancelWalk: () => visitor.controls.cancelWalk(),
      player: () => visitor.player,
    });
    const stay = new Stay(visitor.index, new HotelCinematic(actor?.camera ?? this.deps.camera), lift);
    this.stays[visitor.index] = stay;
    return stay;
  }

  /** The stay of whoever a thing is done for: `by`'s, or player one's when nobody is named. */
  private stayFor(by?: Actor | null): Stay {
    const visitor = by ? this.occupancy.of(by.player) : null;
    return visitor ? this.stayOf(visitor) : this.mine;
  }

  /** The child a stay is, as the hotel's doors know her. Null before anybody is attached. */
  private visitorOf(stay: Stay): Visitor | null {
    return this.occupancy.all[stay.index] ?? null;
  }

  /** Her body. */
  private herOf(stay: Stay): Player | null {
    return this.occupancy.all[stay.index]?.player ?? null;
  }

  /** Her, as the park knows her: her store, pets, controls and screen. Null for a check's stand-in. */
  private actorOf(stay: Stay): Actor | null {
    const her = this.herOf(stay);
    return her && this.players ? this.players.of(her) : null;
  }

  /** Her own saved character. Player one's when the park has not said who she is. */
  private storeOf(stay: Stay): CharacterStore {
    return this.actorOf(stay)?.store ?? gameStore;
  }

  /** Her own save's flags: her key is hers. */
  private flagsOf(stay: Stay): SaveFlags {
    return stay.index === 0 ? saveFlags : flagsOf(this.storeOf(stay));
  }

  /** The pets that follow her: player one's line as `World` handed it over, another child's her own. */
  private paradeOf(stay: Stay): PetParadeLink | null {
    return stay.index === 0 ? this.petParade : (this.actorOf(stay)?.parade ?? null);
  }

  /** Her walk, camera and iris. */
  private handsOf(stay: Stay): SpaceTransitionControls {
    return this.visitorOf(stay)?.controls ?? this.controls;
  }

  /** Her controls this frame: the frame's own are player one's. */
  private inputOf(stay: Stay, context: FrameContext): PlayerControls | null {
    return stay.index === 0 ? context.input : (this.actorOf(stay)?.controls ?? null);
  }

  /** Whether any child has been given her key: the suite's lock is one wall, and comes down for the first. */
  private anyoneHasKey(): boolean {
    if (saveFlags.hasHotelKey()) return true;
    const all = this.players?.all;
    if (all) for (let i = 1; i < all.length; i += 1) if (flagsOf(all[i]!.store).hasHotelKey()) return true;
    return false;
  }

  /** Whether `player` is in the strip of floor in front of her room's lift doors. */
  private atLiftDoors(player: Player): boolean {
    const room = this.roomOf(player);
    if (!room) return false;
    const lift = hotelDoorBands(room).find((band) => band.kind === 'lift');
    return lift !== undefined && bandContains(lift, player.position.x, player.position.z);
  }

  get liftPanel(): LiftPanelSource {
    return this.lift;
  }

  /**
   * Every room with its own bathroom (issue #272 — five of the hotel's six
   * rooms; `CORRIDOR` shares the suite's, see `dressCorridor`).
   *
   * `check:hotel` walks this list rather than keeping its own copy of which
   * floors have one and where the fittings stand — CLAUDE.md's "one owner;
   * everyone else asks" — so a floor added here without a bathroom shows up
   * as a probe failure rather than as a silent gap.
   */
  get bathroomRooms(): readonly HotelRoom[] {
    return [...this.bathrooms.keys()];
  }

  /** World-metre pan and basin positions for `room`'s bathroom, or `null` if
   *  it has none. See {@link bathroomRooms}. */
  bathroomFixtures(
    room: HotelRoom,
  ): { readonly pan: { readonly x: number; readonly z: number }; readonly basin: { readonly x: number; readonly z: number } } | null {
    const bathroom = this.bathrooms.get(room);
    if (!bathroom) return null;
    return {
      pan: { x: room.originX + bathroom.panX, z: room.originZ + bathroom.panZ },
      basin: { x: room.originX + bathroom.basinX, z: room.originZ + bathroom.basinZ },
    };
  }

  /** The cinematic camera's aspect, from `Game`'s resize handler. */
  resizeCinematic(width: number, height: number): void {
    this.mine.cine.resize(width, height);
    this.tvWindow.width = width;
    this.tvWindow.height = height;
    // Watched in a child's own half, the telly is fitted to her half: again, now the window has changed.
    if (this.tvPane) this.tvPane.stale();
    else this.suiteTv?.resize(width, height);
  }

  /** The window, as `Game` last said: what the telly is fitted to when nobody watches it in a half. */
  private readonly tvWindow = { width: 16, height: 9 };
  /** `Game`'s seam for the whole screen's watch: player one's, with one player. */
  private tvSeam: ((watch: TvWatch | null) => void) | null = null;
  /** The watch in one child's own half, while there is one (two players). */
  private tvPane: TvInPane | null = null;

  /** Set by `Game`: she has sat down to watch the telly, or got up — see `SuiteTv.onWatch`. */
  set onTvWatch(seam: ((watch: TvWatch | null) => void) | null) {
    this.tvSeam = seam;
  }

  /**
   * **Whose screen a watch has** (`SuiteTv.onWatch`). With one player the
   * whole screen's, through `Game`'s seam, as it always was. With two, her
   * own half's ({@link TvInPane}), whichever child sat down: the other child
   * is drawn and plays on, or sits down beside her and watches too.
   */
  private tvWatched(watch: TvWatch | null): void {
    if (!watch) {
      if (this.tvPane) {
        this.tvPane.end();
        this.tvPane = null;
      } else this.tvSeam?.(null);
      return;
    }
    const actor = this.suiteTv?.watcher ?? this.players?.first ?? null;
    if (actor?.screen && this.players?.shared && this.suiteTv) {
      this.tvPane = new TvInPane(watch, this.suiteTv, this.tvWindow, (each) => this.tvSweeps.of(each));
      this.tvPane.join(actor, actor.screen);
    } else if (!actor || actor.index === 0) this.tvSeam?.(watch);
  }

  /** The watch `player` has in her own half of a shared screen, for a click or a tap of hers on the remote; null otherwise. */
  tvWatchOf(player: Player): TvWatch | null {
    return this.tvPane?.has(player) ? this.tvPane.watch : null;
  }

  /** Each child's own view into the telly and home from it, with two players. */
  private readonly tvSweeps = new PerPlayer((actor) => new OwnSweep(actor));

  /** The pets that watch with whoever is sat: her own line. */
  private tvPets(): PetParadeLink | null {
    const actor = this.suiteTv?.watcher;
    return actor && actor.index > 0 ? actor.parade : this.petParade;
  }

  /** True while she is sat watching the telly. */
  get watchingTv(): boolean {
    return this.suiteTv?.watching ?? false;
  }

  /** True while the telly wants the park in the scene — `SuiteTv.showsPark`. */
  get showsParkOnTv(): boolean {
    return this.suiteTv?.showsPark ?? false;
  }

  /** Set by `Game`: the real park, for the park tour — `SuiteTv.parkView`. */
  set tvParkView(view: ParkView | null) {
    if (this.suiteTv) this.suiteTv.parkView = view;
  }

  /** Up off the telly sofa — the remote's ×, or a tap anywhere. A no-op when she is not sat. */
  stopWatchingTv(): void {
    this.suiteTv?.standUp();
  }

  /** The telly's picture, from `Game.draw` before the park is drawn. Nothing while nobody watches. */
  renderTv(renderer: WebGLRenderer): void {
    this.suiteTv?.render(renderer);
  }

  /** The `/hotel-tv` deep link's midpoint: in the suite, sat on the telly sofa, the telly on. */
  enterTv(): void {
    const player = this.player;
    if (!player || !this.suiteTv) return;
    this.inside = true;
    this.hotelRoot.visible = true;
    this.suiteTv.arriveAndSit();
  }

  /**
   * Where the camera stands to look out of `room`'s window — the tower's real
   * place in the park, at this storey's proportional height up its spire.
   *
   * **Public because `check:hotel` asserts on it**, and because the
   * alternative is the check recomputing the formula from the same inputs,
   * which is a check that agrees with a copy of the code rather than with the
   * code. It is one expression and it has one owner.
   */
  windowVantage(room: HotelRoom): Vector3 {
    const storey = HOTEL_FLOORS[room.liftFloor ?? 0]?.storey ?? 0;
    const ground = terrainHeight(this.facadeX, this.facadeZ);
    // Proportional up the spire, and never right at the tip — the top floor
    // looks out of the tower, not off the end of it.
    const height = ground + 2.5 + (storey / TOP_STOREY) * (this.towerHeight - 5);
    // **On the plaza's side of the tower, by construction.** Two drafts got
    // this wrong by measuring off the doorway: 3.2 m from the tower's centre
    // was *inside* the 7.2 m-wide base cluster, and 8.5 m out along the
    // facade's yaw still left the spire between the camera and the plaza it
    // was about to look at — both watched as crystal filling a third of the
    // frame (QA, then /view, 7 Aug 2026). Standing 8.5 m out along the line
    // from the tower **toward the plaza** puts the crystal behind the lens,
    // whatever yaw the solver gave the doorway.
    const toPlazaX = PLAZA.x - this.facadeX;
    const toPlazaZ = PLAZA.z - this.facadeZ;
    const along = Math.hypot(toPlazaX, toPlazaZ) || 1;
    const out = 8.5;
    return new Vector3(
      this.facadeX + (toPlazaX / along) * out,
      height,
      this.facadeZ + (toPlazaZ / along) * out,
    );
  }

  /**
   * Where a child stands to look at each painting, in world metres — for
   * `check:hotel`, which asserts none of them is inside the furniture.
   */
  get artworkStands(): readonly { readonly x: number; readonly z: number; readonly art: number }[] {
    return this.artworks.map((art) => ({
      x: art.x + art.normalX * 1.9,
      z: art.z + art.normalZ * 1.9,
      art: art.art,
    }));
  }

  /**
   * Where each painting actually hangs, world metres, plus which room it is
   * in — for `check:hotel`'s mezzanine-occlusion probe (issue #271), which
   * needs the room's own mezzanine plan alongside the built position and
   * cannot get both from {@link artworkStands} alone.
   */
  get artworkPlacements(): readonly {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly room: HotelRoom;
  }[] {
    return this.artworks.map((art) => ({ x: art.x, y: art.y, z: art.z, room: art.room }));
  }

  /**
   * One frame of whichever camera moment is running, and the seam.
   *
   * `onCinematic` is told **only when the answer changes** — handing `Game` the
   * same camera object sixty times a second would be sixty assignments to
   * `cameraOverride` for one decision, and the one frame that matters (the
   * hand-back) would be indistinguishable from the fifty-nine that do not.
   */
  private updateCinematic(stay: Stay, dt: number): void {
    const camera = stay.cine.update(dt);
    const her = this.herOf(stay);
    if (stay.closeUp && her) stay.closeUp.update(her.model.root);
    const on = camera !== null;
    if (on !== stay.cineOn) {
      stay.cineOn = on;
      this.showThrough(stay, camera);
    }
    // In her own part of a shared screen the shot is as wide as her picture is, not as the window.
    if (camera && stay.letGoCamera) {
      const aspect = this.actorOf(stay)?.camera?.camera.aspect;
      if (aspect !== undefined && camera.aspect !== aspect) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
    }
  }

  /**
   * **Whose picture a moment's camera has.** With one player it is the
   * screen's, through `Game`'s seam, as it always was. With two it is the
   * picture of the child whose moment it is and nobody else's: her own
   * screen's claim, let go when the shot ends.
   */
  private showThrough(stay: Stay, camera: PerspectiveCamera | null): void {
    if (!camera) {
      if (stay.letGoCamera) {
        stay.letGoCamera();
        stay.letGoCamera = null;
      } else if (stay.index === 0) this.onCinematic?.(null);
      return;
    }
    const screen = this.actorOf(stay)?.screen ?? null;
    if (screen && this.players?.shared) stay.letGoCamera = screen.claimCamera({ camera });
    else if (stay.index === 0) this.onCinematic?.(camera);
  }

  /**
   * A press, while a held shot is up — the way out of a picture or a window.
   *
   * Jim asked for *"any-press exit"*, and any press genuinely means any: a tap,
   * a click, a key, a controller button (`InputSystem.anyPress`, `pointerPress`).
   */
  private dismissView(stay: Stay): void {
    if (!stay.cine.dismissible) return;
    if (stay.moment === 'window') {
      // A window closes behind the same soft fade it opened behind, rather
      // than flying the camera back across four hundred metres of park.
      this.handsOf(stay).iris(() => stay.cine.cancel());
      return;
    }
    stay.cine.dismiss();
  }

  /**
   * True while the player is in any of the hotel's own spaces.
   *
   * `World` OR-s this with the castle's `playerInRoofedInterior` into the one
   * question it asks `DayNight`: *is the player in **any** interior?* Jim,
   * having played it: *"the hotel shouldn't have a night/day cycle like
   * outdoors."* Every room here counts — there is no roof terrace to be an
   * exception, and a hotel room being open-topped is a *camera* decision, not
   * a statement that it is outdoors.
   */
  /** True while she is in one of the hotel's rooms — `Hotel`'s way to ask. */
  get isInside(): boolean {
    return this.inside;
  }

  /** Whether `player`, either child, is in one of the hotel's rooms. */
  isInsideFor(player: Player): boolean {
    return this.occupancy.of(player)?.inside ?? false;
  }

  get playerIsInside(): boolean {
    // **False while she is looking out of a window**, even though she has not
    // moved. This getter has exactly one consumer — `World.playerInAnyInterior`,
    // which feeds `DayNight.setIndoors` — so it is not really "is she indoors"
    // but "should the sky's own lights be off". During a window view the
    // camera is out in the park, and `setIndoors(true)` switches off the sun,
    // the fill and the ambient: the view would be of a park lit by nothing at
    // all. Answering the question that is actually being asked is cheaper and
    // truer than adding a second flag that has to be kept in step with this
    // one.
    return this.inside && this.mine.moment !== 'window';
  }

  /**
   * True while a nap is in progress — {@link napping}, exposed for `World`
   * to read.
   *
   * The only consumer is `World.update`, which feeds it straight to
   * `DayNight.setNapSkyOverride` before `dayNight.update` runs, so the shared
   * {@link Sky} backdrop visible over the suite's own open wall line paints
   * as real night for exactly the frames a nap is running — see
   * `DayNight`'s own doc comment on `setNapSkyOverride` for why this is a
   * sky-only override and not a second `setIndoors`. `Hotel` decides *when*;
   * `DayNight` remains the one place that decides what "night" looks like.
   */
  get isNapping(): boolean {
    return this.napping;
  }

  /** Whether `player`, either child, is asleep in one of the suite's beds. */
  nappingOf(player: Player): boolean {
    const visitor = this.occupancy.of(player);
    return visitor !== null && this.stays[visitor.index]?.napping === true;
  }

  /**
   * Whether `player`'s picture is of the park, from a window of the tower,
   * while the hotel stays drawn for the other child: the window moment with
   * two players. With one the hotel is hidden outright instead
   * ({@link lookOutside}) and this is never true.
   */
  looksOut(player: Player): boolean {
    const visitor = this.occupancy.of(player);
    return visitor !== null && this.stays[visitor.index]?.out === true;
  }


  /**
   * The hotel's guests, as park-NPC bodies for `NpcSystem` to run.
   *
   * Read once, by `World`, when it builds the crowd — which is why the hotel
   * is constructed before `NpcSystem` there. See `NpcSystem`'s `ResidentSpec`
   * for the split, and `HotelGuests.ts` for why there is no movement code left
   * in this building at all.
   */
  get residents(): readonly ResidentSpec[] {
    return this.guests;
  }

  /** The receptionist's bubble, for `World` to register with the park's `LabelManager`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [this.receptionBubble];
  }

  /**
   * Every pet bed: where it is (room-local, and in world metres), which
   * bedroom it stands in, whose it is, and whether that pet is actually
   * asleep in it right now — `check:hotel`'s way of proving issue #275's "all
   * the pets go to sleep too" without reaching into a private field.
   *
   * `asleep` is answered by the parade, because the parade owns the pet. Two
   * places with an opinion about whether an animal is in a bed is precisely
   * the bug this list used to be able to hide (a pet handle of the hotel's
   * own, lying in the bed, while the animal the child was watching was
   * somewhere else entirely), so there is now nothing here to disagree with:
   * a bed knows its uid, and the uid's owner knows the rest.
   */
  get petBeds(): readonly {
    readonly x: number;
    readonly z: number;
    readonly worldX: number;
    readonly worldZ: number;
    readonly bedIndex: number;
    readonly asleep: boolean;
    readonly uid: string | null;
    readonly spot: PetBedSpot;
  }[] {
    return this.petBedRoster.map((bed) => ({
      x: bed.x,
      z: bed.z,
      worldX: SUITE.originX + bed.x,
      worldZ: SUITE.originZ + bed.z,
      bedIndex: bed.bedIndex,
      asleep: this.petIsAsleep(bed),
      uid: bed.uid,
      spot: bed.spot,
    }));
  }

  /** Player one: `Hotel.attachPlayer` has already made her the first visitor. */
  attachPlayer(player: Player): void {
    this.suiteTv?.attachPlayer(player);
  }

  /**
   * Adopt a player RESTORED into a hotel room (a reload mid-visit). Being in
   * a room is not just a coordinate — the room must be visible, the play
   * bounds re-bound, `inside` true — and none of that has happened at
   * construction. Called once from `Game` after the spawn resolves; a
   * no-op for a garden spawn. This is what stops the QA-observed limbo of
   * "save says hotel.lobby, player stands at the plaza".
   */
  adoptRestoredPlayer(): void {
    const room = this.currentRoom();
    if (!room) return;
    this.inside = true;
    this.hotelRoot.visible = true;
    this.spaces.holdOff();
  }

  /**
   * **A hotel room's open area**, for the put-down rule (`world/dismount.ts`):
   * every place a door or the lift lands her in it — read from the one owner of
   * each ({@link SUITE_DOOR_LANDING} and its siblings, `HotelLift.landing`),
   * never typed again here. Doors first: the first point is a room's way out.
   * World metres.
   */
  openArea(room: HotelRoom): OpenAreaPoint[] {
    const points: OpenAreaPoint[] = [];
    const landing = (spot: { readonly x: number; readonly z: number }): OpenAreaPoint => ({
      x: room.originX + spot.x,
      z: room.originZ + spot.z,
    });
    if (room === LOBBY) points.push(landing(LOBBY_FRONT_LANDING));
    if (room === SUITE) points.push(landing(SUITE_DOOR_LANDING));
    if (room === CORRIDOR) points.push(landing(CORRIDOR_SUITE_LANDING));
    if (hotelDoorBands(room).some((band) => band.kind === 'lift')) points.push(this.lift.landing(room));
    return points;
  }

  /**
   * **She has been taken somewhere else, by something that is not one of the
   * hotel's own doors.** The hotel stops being where she is — every room
   * hidden, the receptionist's words stopped — as walking out of the front door
   * would leave it; no teleport and no play bounds, which the space she went to
   * owns. `check:exits` moves her between spaces this way (its
   * `releaseEverywhere`); nothing in the game does.
   */
  releasePlayer(): void {
    if (!this.inside) return;
    this.inside = false;
    // Still drawn while the other child is in a room.
    this.hotelRoot.visible = this.occupancy.any;
    this.speech = null;
    this.receptionBubble.setText(null);
  }

  /** The same for a child who is not player one: put beside player one, she is no longer in here. */
  releaseVisitor(visitor: Visitor): void {
    if (!visitor.inside) return;
    visitor.inside = false;
    this.hotelRoot.visible = this.occupancy.any;
  }

  // ---------------------------------------------------------------- zones


  /**
   * What `by` can do in the room she is in (player one, when nobody is
   * named). **Every zone here is every child's** (`everyone`): its chip is
   * made for whoever asks, and pressed it acts on her, with her own stay, her
   * own store and her own picture.
   */
  interactZones(by?: Actor): InteractZone[] {
    // Outside, the tower's own zone is `Hotel`'s.
    const visitor = by ? this.occupancy.of(by.player) : this.occupancy.first;
    if (!visitor?.inside) return [];
    const zones: InteractZone[] = [];
    const room = this.roomOf(visitor.player);
    if (!room) return zones;
    const stay = this.stayOf(visitor);

    if (room === LOBBY) {
      // Derived from RECEPTION_X/Z — the same numbers the desk itself is
      // placed by — never a second literal. The zone used to keep the desk's
      // *old* spot and sent a child to check in beside the staircase.
      const x = LOBBY.originX + RECEPTION_X;
      const z = LOBBY.originZ + RECEPTION_Z;
      zones.push({
        id: 'hotel-reception',
        label: 'reception',
        x,
        y: 1,
        z,
        pickRadius: 2.6,
        // Straight in front of the counter. The old step-east dodge was for
        // the statue's silhouette when the desk sat on the axis; the desk is
        // in the east bay now and nothing stands between her and the lens.
        standX: x,
        standZ: z + 2.4,
        outline: outlineOf(this.receptionDesk),
        verb: 'Check in',
        everyone: true,
        // Her own key: the desk checks in each child once.
        actions: (who) =>
          this.flagsOf(this.stayFor(who)).hasHotelKey()
            ? pressAction('Say hello!', (her) => this.wave(her), 'hand')
            // The receptionist who hands the key over (`ui/thingIcon.ts`) — the game draws no key.
            : pressAction('Check in here!', (her) => this.checkIn(her), 'key', livePicture('hotel:receptionist', this.receptionist?.root, FACE_ON_VIEW)),
      });
    }

    // The suite door, from the corridor side — a sign that says whose door it
    // is and, until reception has handed the key over, what to do about it.
    //
    // **The actions are real, or the sign never appears at all**:
    // `Selection.selectable` drops any zone whose `actions()` is empty, so
    // the first version of this — `actions: () => []`, on the theory that a
    // sign needs no button — was a sign a child could never see (QA, 7 Aug
    // 2026). With the key the chip walks her in, which the door would also do
    // by touch; without it the chip blinks the star and says where the key
    // lives, which is the gentle refusal Jim asked for with a button on it.
    if (room === CORRIDOR) {
      const hasKey = this.flagsOf(stay).hasHotelKey();
      zones.push({
        id: 'hotel-yours-door',
        label: 'your door',
        x: CORRIDOR.originX + CORRIDOR.halfX - 0.6,
        y: 1.2,
        z: CORRIDOR.originZ,
        pickRadius: 2.4,
        standX: CORRIDOR.originX + CORRIDOR.halfX - 2.4,
        standZ: CORRIDOR.originZ,
        standRadius: 2.6,
        outline: outlineOf(this.yoursDoor),
        verb: hasKey ? 'Go in' : 'Locked',
        everyone: true,
        actions: () =>
          hasKey
            // Her door, star and plaque, as it stands (`ui/thingIcon.ts`).
            ? pressAction('Go in — this is yours!', (her) => this.enterSuiteThroughDoor(her), 'star', livePicture('hotel:yoursDoor', this.yoursDoor, FACE_ON_VIEW))
            : pressAction('Where is my key?', () => this.blinkYoursStar(), 'key', livePicture('hotel:yoursDoor', this.yoursDoor, FACE_ON_VIEW)),
      });
    }

    // The paintings — one "Look!" each. See `lookAtArt`.
    for (const art of this.artworks) {
      if (art.room !== room) continue;
      zones.push({
        id: `hotel-art-${art.id}`,
        label: 'painting',
        x: art.x,
        y: art.y,
        z: art.z,
        pickRadius: 2,
        standX: art.x + art.normalX * 1.9,
        standZ: art.z + art.normalZ * 1.9,
        standRadius: 2.4,
        outline: outlineOf(art.painting),
        verb: 'Look',
        everyone: true,
        // One child at a painting: she stands square in front of it. The other is not offered it meanwhile.
        actions: (who) =>
          this.lookedAtByOther(art, this.stayFor(who))
            ? []
            : pressAction('See the painting', (her) => this.lookAtArt(art, her), 'frame', livePicture(`hotel:art:${art.id}`, art.painting, { yaw: 0, pitch: 0 })),
      });
    }

    // The windows — one per wall that has any, at the middle pane. One zone
    // per *wall* rather than per pane on purpose: forty-one panes would be
    // forty-one selectable things in a hotel with four other verbs in it.
    for (const side of ['north', 'west'] as const) {
      const wall = room.windows[side];
      if (!wall || wall.at.length === 0) continue;
      // A wall may declare its panes light-only — see `WindowWall.lookZone`
      // (the suite's west pane lights the bathroom, whose own tap target
      // cannot share the little room with a second verb).
      if (wall.lookZone === false) continue;
      const stand = 1.8;
      const paneX = (at: number): number =>
        side === 'north' ? room.originX + at : room.originX - room.halfX + 0.4;
      const paneZ = (at: number): number =>
        side === 'north' ? room.originZ - room.halfZ + 0.4 : room.originZ + at;
      // **Only a pane the tap-spacing rule allows.** The suite's west panes
      // flank the corridor doorway, and a zone there ate every tap aimed at
      // the door — Jim's "isn't possible to leave the hotel room on mobile"
      // (8 Aug 2026). The rule lives in `world/tapSpacing.ts`; a wall with no
      // compliant pane simply offers no zone, and the room's other wall
      // carries "Look out".
      const bands = hotelDoorBands(room);
      const clearOfDoors = (at: number): boolean =>
        bands.every(
          (band) =>
            distanceToBand(band, paneX(at), paneZ(at)) - WINDOW_PICK_RADIUS >=
            TAP_FINGER_METRES,
        );
      const candidates = wall.at.filter(clearOfDoors);
      if (candidates.length === 0) continue;
      // Middle pane by preference — but only a pane a child can actually
      // stand at. The breakfast room's middle north pane is behind the
      // buffet counter, and a zone whose stand spot is inside a counter is
      // a chip that never comes in range (QA, 8 Aug 2026). The physics
      // world is the authority on "can stand here", so ask it, nearest the
      // middle first. A layout that knows better says so with `zoneAt`.
      const middleOf = wall.at[Math.floor(wall.at.length / 2)] ?? 0;
      /**
       * Somewhere clear to stand and look through this pane, or `null`.
       *
       * **Searched, not assumed.** A fixed 1.8 m straight out from the glass
       * is one guess, and in the corridor it is wrong at every single pane:
       * the row of pet statues stands right across that line, so every
       * candidate stand spot was pushed 0.77 m and landed outside the zone's
       * own 2.2 m pick radius — the verb existed and could never come into
       * range. There are clear gaps between those statues, and this finds
       * them: straight out first, then further out, then to either side,
       * never further from the pane than the pick radius, or she would arrive
       * and still not be offered it.
       */
      const standSpotFor = (at: number): { x: number; z: number } | null => {
        const px = paneX(at);
        const pz = paneZ(at);
        // Inward from the glass, and along the wall.
        const inX = side === 'north' ? 0 : 1;
        const inZ = side === 'north' ? 1 : 0;
        for (const lateral of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4]) {
          for (const depth of [stand, 1.4, 2.2, 1.0, 2.6, 0.8]) {
            // She must end up inside the pick radius, or the walk arrives at
            // a spot the picker will not answer from.
            if (Math.hypot(depth, lateral) > WINDOW_PICK_RADIUS - 0.1) continue;
            const sx = px + inX * depth + inZ * lateral;
            const sz = pz + inZ * depth + inX * lateral;
            if (this.physics.standsClear(STANDING_BODY, sx, STAND_LIFT, sz, { people: false })) return { x: sx, z: sz };
          }
        }
        return null;
      };
      const ordered = [...candidates].sort(
        (a, b) => Math.abs(a - middleOf) - Math.abs(b - middleOf),
      );
      const middle =
        wall.zoneAt ?? ordered.find((at) => standSpotFor(at) !== null) ?? candidates[0] ?? 0;
      const x = paneX(middle);
      const z = paneZ(middle);
      const spot = standSpotFor(middle);
      zones.push({
        id: `hotel-window-${room.space}-${side}`,
        label: 'window',
        x,
        y: Math.min((wall.sill + wall.head) / 2, LOOK_ZONE_MAX_Y),
        z,
        pickRadius: WINDOW_PICK_RADIUS,
        standX: spot ? spot.x : side === 'north' ? x : x + stand,
        standZ: spot ? spot.z : side === 'north' ? z + stand : z,
        standRadius: 2.6,
        verb: 'Look out',
        everyone: true,
        actions: () => pressAction('See the view', (her) => this.lookOutside(room, her), 'window'),
      });
    }

    for (const chair of this.chairs) {
      if (chair.room !== room) continue;
      // Somebody is already sitting there. See `seatGuests`. The other child
      // counts: first come, first served, and a taken chair offers nothing.
      if (chair.taken || this.satByOther(chair, stay)) continue;
      zones.push({
        id: `hotel-chair-${chair.id}`,
        label: 'breakfast chair',
        x: chair.x,
        y: 1,
        z: chair.z,
        pickRadius: 1.6,
        standX: chair.x - Math.sin(chair.facing) * 0.9,
        standZ: chair.z - Math.cos(chair.facing) * 0.9,
        standRadius: 2.2,
        outline: outlineOf(chair.model),
        // Sitting is a ride as far as the engine cares, and a zone is not
        // selectable while riding unless it says so — the train's own 'Get
        // off' precedent. Without this, sitting down eats every chip
        // including 'Hop down' and a child is stuck at the table forever.
        selectableWhileRiding: true,
        verb: 'Sit',
        everyone: true,
        actions: (who) =>
          this.stayFor(who).seatedAt === chair.id
            ? [
                ...BREAKFASTS.map((food) => ({
                  id: `eat-${food.kind}`,
                  label: food.label,
                  glyph: food.glyph,
                  thing: food.thing,
                  run: (her?: Actor) => this.eat(food.kind, her),
                })),
                // "Leave breakfast", not "Hop down" (Jim, 7 August 2026): the
                // chip has to say what leaving *this* is, because a child sat
                // at a table reads "Hop down" as another thing to do at the
                // table rather than as the way out of it.
                { id: 'hop-down', label: 'Leave breakfast', ...(by !== undefined && by.index > 0 && { hop: true as const }), run: (her?: Actor) => this.standUp(this.stayFor(her)) },
              ]
            : pressAction('Have breakfast', (her) => this.sitAt(chair, her), 'seat', BREAKFASTS[0]?.thing),
      });
    }

    // The bathroom — the castle's toilets zone, one per floor now (issue
    // #272). One zone for the whole two-beat routine (flush, then wash),
    // anchored on the pan with its stand spot inside the room, so tapping it
    // walks her in and the privacy roof has already closed over her by the
    // time the flush plays.
    const bathroom = this.bathrooms.get(room);
    if (bathroom) {
      zones.push({
        id: `hotel-bathroom-${room.space}`,
        label: 'bathroom',
        x: room.originX + bathroom.panX,
        y: 1,
        z: room.originZ + bathroom.panZ,
        // A bed-sized target: any bigger and the pick area reaches the
        // bathroom doorway's band (`hotelDoorBands`), and a doorway a zone
        // covers is a doorway a phone cannot use. Per-room, because a floor
        // nook has closer neighbours than the suite's own bathroom did —
        // see {@link buildBathroomFixtures}.
        pickRadius: bathroom.pickRadius,
        standX: room.originX + bathroom.standX,
        standZ: room.originZ + bathroom.standZ,
        standRadius: 2.2,
        outline: outlineOf(bathroom.pan),
        verb: 'Use',
        // The pan is one child's at a time, and nothing is done to her: whoever presses, it flushes.
        everyone: true,
        actions: () =>
          bathroom.routine.busy
            ? []
            : pressAction('Use the toilet!', () => bathroom.routine.use(), 'toilet', TOILET_THING),
      });
    }

    // The telly is one child's at a time, whichever sat down first (`SuiteTv`).
    if (room === SUITE && this.suiteTv) zones.push(...this.suiteTv.zones());

    for (const bed of this.beds) {
      if (room !== SUITE) continue;
      zones.push({
        id: `hotel-bed-${bed.id}`,
        label: 'your bed',
        x: bed.x,
        y: 1,
        z: bed.z,
        pickRadius: 1.8,
        standX: bed.x,
        standZ: bed.z + 1.5,
        standRadius: 2.4,
        outline: outlineOf(bed.model),
        verb: 'Sleep',
        everyone: true,
        // A bed is one child's: the other is offered one of the other two.
        actions: (who) =>
          this.stayFor(who).napping || this.sleptInByOther(bed, this.stayFor(who)) ? [] : pressAction('Have a sleep', (her) => this.nap(bed, her), 'zzz'),
      });
    }

    return zones;
  }

  /**
   * Ghost the lobby's overhang whenever it is between the player and the
   * camera — the hotel's answer to the castle's cutaway.
   *
   * The test is exact rather than sampled, because the camera is orthographic
   * (one fixed view direction everywhere) and the decks are axis-aligned
   * rectangles: `mezzanineHidesPoint` marches from a point along the view
   * direction to each deck's walking surface and asks whether it lands on it.
   * Three heights up her body, the same three `check:hotel` raycasts, so what
   * fades and what the probe calls hidden are the same question asked twice
   * in two different ways.
   */
  private updateOverhangCutaway(context: FrameContext): void {
    if (this.lobbyOverhang && !this.overhangRegistered) {
      this.overhangFader.addLayer(this.lobbyOverhang);
      this.overhangRegistered = true;
    }
    if (!this.overhangRegistered) return;
    const plan = LOBBY.mezzanine;
    let hidden = false;
    // Ghosted for whichever child it hides: the gallery is one thing, drawn once, so it fades for both pictures.
    const visitors = this.occupancy.all;
    for (let i = 0; plan && !hidden && i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      const player = i === 0 ? context.playerPosition : visitor.player.position;
      if (!player || !visitor.inside || this.roomOf(visitor.player) !== LOBBY) continue;
      const localX = player.x - LOBBY.originX;
      const localZ = player.z - LOBBY.originZ;
      for (const fraction of OVERHANG_BODY_FRACTIONS) {
        if (mezzanineHidesPoint(plan, localX, player.y + PLAYER_HEIGHT * fraction, localZ)) {
          hidden = true;
          break;
        }
      }
    }
    this.overhangFader.setVisibleUpTo(hidden ? -1 : null);
    this.overhangFader.update(context.dt);
  }

  /**
   * Eases {@link napDim} toward 1 while {@link napping} is running and back
   * to 0 once it stops, over {@link NAP_FADE_SECONDS}, and hands the result
   * straight to {@link lighting}'s own `setNapDim` — issue #279's follow-up,
   * *"the lighting should dim when sleeping"*.
   *
   * Driven off `napping` rather than folded into `nap`'s one-shot call:
   * `nap` only runs once, at the start, and the *un*-dim on waking needs
   * exactly the same easing run in reverse — one continuous fade toward
   * whichever target is live is simpler than a start-side tween and a
   * separate end-side one that has to agree with it.
   */
  private updateNapDim(dt: number): void {
    const target = this.everyoneHereSleeps() ? 1 : 0;
    const step = dt / NAP_FADE_SECONDS;
    this.napDim = target > this.napDim
      ? Math.min(target, this.napDim + step)
      : Math.max(target, this.napDim - step);
    this.lighting.setNapDim(this.napDim);
  }

  /**
   * Rises and fades every sleeper's own "Z" glyphs while {@link napping} is
   * running, and hides them the instant it stops — see {@link buildNapGlyphs}.
   *
   * Each glyph loops its own {@link NAP_Z_BURST_PERIOD_SECONDS} period
   * independently (via its own `phase`), spending the first
   * {@link NAP_Z_CYCLE_SECONDS} of it rising and fading, and the rest sitting
   * at zero opacity — a silent pause. Because all {@link NAP_Z_COUNT} glyphs
   * in one sleeper's set launch within {@link NAP_Z_BURST_SPREAD_SECONDS} of
   * each other (see `phase` in {@link makeNapGlyphSet}) rather than spread
   * evenly across the whole period the way they used to be, they are
   * airborne together and idle together: a burst, then a gap, not a steady
   * one-at-a-time drip.
   */
  private updateNapGlyphs(elapsed: number): void {
    for (const sleeper of this.napGlyphSleepers) {
      const anchor = sleeper.anchor();
      for (const glyph of sleeper.glyphs) {
        if (!anchor) {
          glyph.mesh.visible = false;
          continue;
        }
        glyph.mesh.visible = true;
        const periodPos =
          ((elapsed + glyph.phase) % NAP_Z_BURST_PERIOD_SECONDS + NAP_Z_BURST_PERIOD_SECONDS) %
          NAP_Z_BURST_PERIOD_SECONDS;
        // Clamped to 1: past its own rise-and-fade, a glyph holds at the top
        // of its climb with zero opacity (below) for the rest of the pause,
        // rather than the unclamped ratio ever driving its scale or drift
        // back up as the period wraps.
        const t = Math.min(periodPos / NAP_Z_CYCLE_SECONDS, 1);
        const drift = Math.sin(t * Math.PI * 2) * 0.05;
        glyph.mesh.position.set(anchor.x + drift, anchor.y + t * NAP_Z_RISE, anchor.z);
        glyph.mesh.scale.setScalar(lerp(0.6, 1.3, t));
        const material = glyph.mesh.material as MeshToonMaterial;
        material.opacity = smoothstep(0, 0.18, t) * (1 - smoothstep(0.72, 1, t));
      }
    }
  }

  // ---------------------------------------------------------------- frame

  update(context: FrameContext): void {
    if (this.suiteTv?.watching) {
      // Her own controls have the remote: the frame's are player one's.
      const watcher = this.suiteTv.watcher;
      this.suiteTv.update(context.dt, watcher && watcher.index > 0 && watcher.controls ? watcher.controls : context.input);
      this.tvPane?.update();
    }
    if (this.players?.shared) for (const actor of this.players.all) this.tvSweeps.peek(actor)?.update(context.dt);
    // The key turning in the lock. Before the player-null return, so a
    // headless world (check:hotel) can watch the door open too — and before
    // the drawn gate below, because it is the collision world's, not a picture.
    // One wall for everybody: it comes down with the first key, and a child
    // without hers is turned back by the door's words (`checkDoorways`).
    if (this.suiteLockSolid && this.anyoneHasKey()) {
      this.physics.removeSolid(this.suiteLockSolid);
      this.suiteLockSolid = null;
    }
    // **Nothing else while the hotel is not drawn** (120 fps plan, step 3):
    // she is in the park or another building, and every line of
    // {@link animate} is a room nobody can see — the statue's turntable, the
    // disco balls, the shopkeepers, the children at breakfast, the lift and
    // the doors. `check:undrawn-still` counted 5,384 changes to them in ten
    // seconds of the garden before this gate.
    //
    // **But never while a child is looking out of a window.** With one player
    // that look hides the hotel itself ({@link lookOutside}), and its camera
    // and the press that ends it are this frame's: gated off, the shot never
    // started and never ended, and she was left held in an undrawn room for
    // good (found 1 Jan 2027, on the build this was converted from).
    if (!isDrawn(this.hotelRoot) && !this.someoneAtAWindow()) return;
    this.animate(context);
  }

  /**
   * The hotel's frame, while it is drawn — see {@link update}. Public only so
   * `check:undrawn-still --mutate` can put back the shape before the gate.
   */
  animate(context: FrameContext): void {
    const { dt, elapsed, input } = context;
    const { stays } = this;
    // A press, by the child whose held shot it is, ends it: each with her own controls.
    for (let i = 0; i < stays.length; i += 1) {
      const stay = stays[i];
      if (!stay?.cine.running) continue;
      const pressed = this.inputOf(stay, context);
      if (pressed && (pressed.anyPress || pressed.pointerPress)) this.dismissView(stay);
    }
    // Her wardrobe's doors open for any child in the suite who is at them or
    // in it, so they never shut on one standing in it. With one child, hers.
    this.wardrobeDoors?.update(dt, this.childrenAtWardrobe());
    this.updatePetWardrobe(dt);
    // `this.spaces` is stepped by `Hotel`, which shares it with the front door.
    this.updateOverhangCutaway(context);
    // The nap's own light and sleep glyphs — run unconditionally, like every
    // other always-on frame of this method, so they fade back out correctly
    // even in the frame {@link wakeNap} ends the nap below. The nap's *sky* is
    // not driven here at all any more — see {@link isNapping}.
    this.updateNapDim(dt);
    // No pet-bed frame here any more: the animals in those beds are the
    // parade's own, and `ParadeMember` steps them. This class stopped having
    // a second opinion about where a pet is on 23 Aug 2026 — see
    // {@link sendPetsToBed}.
    this.updateNapGlyphs(elapsed);

    for (let i = 0; i < stays.length; i += 1) {
      const stay = stays[i];
      if (!stay) continue;
      stay.lift.update(dt);
      if (i > 0) this.updateLiftButtons(stay, context);
    }
    // After the lift, so the leaves answer to this frame's phase rather than
    // to last frame's — a door that lags the ride by a frame is a door you can
    // see close on the wrong side of the iris.
    this.updateDoors(dt);
    this.statue.update(dt, elapsed);
    // No guest update here any more: they are ordinary `NpcCharacter`s in
    // `NpcSystem`'s own array and are stepped by it, with the park's crowd,
    // by the park's code — which is the whole point (see `HotelGuests.ts`).
    for (const ball of this.discoBalls) ball.spin.rotation.y = elapsed * 0.5;
    for (const keeper of this.keepers) keeper.setWalkPhase(elapsed * 0.4, 0.5);

    // Five real spot lights per lit ball, so they burn only in the room they
    // are in. `visible = false` takes a light out of three.js's own gather, so
    // this is a genuine saving rather than a dimmer — see `hangDiscoBall`.
    const here = this.currentRoom();
    // Every child's room, once: a ball is lit in each room somebody is in.
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      this.roomsNow[i] = !visitor.inside ? null : i === 0 ? here : this.roomOf(visitor.player);
    }
    for (const rig of this.discoLights) {
      const lit = this.someoneIn(rig.room);
      for (const light of rig.lights) light.visible = lit;
    }
    // Same rule for the sparkle: two `InstancedMesh` rewrites a frame is
    // nothing next to the park, but it is not nothing when she is on the other
    // side of the world and cannot see the ball at all.
    for (const rig of this.sparkles) {
      const near = this.someoneIn(rig.room);
      rig.sparkle.glints.visible = near;
      rig.sparkle.motes.visible = near;
      if (near) rig.sparkle.update(elapsed);
    }


    // Every floor's bathroom clock — the same call the castle makes, every
    // frame, occupancy asked fresh from where she is standing (the roof must
    // lead her in and can never trap her; `building/Toilets.ts`). Only the
    // bathroom in the room she is actually in can be occupied; every other
    // floor's routine simply idles.
    for (const [bathroomRoom, bathroom] of this.bathrooms) {
      const occupied = this.someoneIn(bathroomRoom) && this.bathroomOccupied(bathroomRoom, bathroom);
      bathroom.routine.update(dt, elapsed, occupied);
    }

    // Children at breakfast, a spoonful at a time, and then another bowl.
    for (const diner of this.diners) {
      const { model, eating, bowl } = diner;
      model.body.rotation.x = Math.sin(elapsed * DINER_BOB_RATE + diner.phase) * DINER_BOB;
      model.leftArm.rotation.x = DINER_ARMS;
      model.rightArm.rotation.set(DINER_ARMS, 0, 0);
      model.head.rotation.set(0, 0, 0);
      if (!eating.active && (diner.rest -= dt) <= 0) {
        diner.rest = DINER_REST;
        bowl.eaten(0);
        eating.start(`breakfast.${diner.kind}`, bowl.eaten);
      }
      eating.update(dt, true);
      const face = eating.face ?? 'happy';
      if (face !== diner.face) model.setExpression((diner.face = face));
      eating.pose(true);
    }

    for (let i = 0; i < stays.length; i += 1) {
      const stay = stays[i];
      if (!stay) continue;
      this.updateCinematic(stay, dt);
      this.updateFeast(stay, dt, elapsed);
    }
    this.updateSpeech(dt);
    if (this.speech) {
      // Her anchor was set once, in `dressLobby` — she never moves, so nothing
      // re-sets it here. It survives because `anchorAt` owns it in a field of
      // its own; when the anchor lived in `sprite.position`, the first clamped
      // frame overwrote it and she never got it back (issue #415).
      this.receptionBubble.updateScreenSize(this.deps.camera);
    }

    // The "that door is not yours yet" blink. Driven off `elapsed` like the
    // check-in flash, for the same reason: the same pulse rate every time.
    if (this.refusing > 0) {
      this.refusing -= dt;
      const lit = this.refusing > 0 && Math.sin(elapsed * 11) > 0;
      this.lightYoursStar(lit || this.anyoneHasKey());
    }

    // The check-in flash. Driven off `elapsed` rather than off the countdown
    // so the pulse rate is the same every time, and settled back to zero on
    // the frame it runs out rather than left wherever the sine happened to be.
    if (this.cheer > 0) {
      this.cheer -= dt;
      const pulse = this.cheer > 0 ? 0.25 + Math.abs(Math.sin(elapsed * 8.5)) * 0.95 : 0;
      for (const band of this.cheerLights) band.emissiveIntensity = pulse;
    }

    const player = this.player;
    if (!player) return;

    // **The other child's doors**, on her own change of space: above the
    // nap's return, so she walks about while player one sleeps.
    for (let i = 1; i < visitors.length; i += 1) this.updateDoorsOf(visitors[i]!);

    if (this.napping && this.mine.nappingAt) {
      // No timer here any more — see {@link wakeNap}'s own doc comment for
      // where the other two wake triggers (a tap, a click) live. `jump` is
      // read here rather than in `Player` because `Player.update` returns
      // early for the whole time she is riding (this nap included) and never
      // reaches its own jump handler at all, so nothing there would ever see
      // this press regardless of which one runs first in a frame.
      if (input.justPressed('jump')) this.wakeNap();
      return;
    }

    if (!this.spaces.isChanging && !player.riding) {
      this.checkDoorways(this.occupancy.first!);
      this.checkWardrobe(this.occupancy.first!);
    }

    // Nobody falls out of the world. Every doorway is a portal or a wall, but
    // the proof is a backstop rather than an audit of doorways: anything that
    // still slips a trigger — a cooldown window, a dropped frame, a door not
    // written yet — lands back in the room it fell from, not in the void.
    if (this.inside && !this.spaces.isChanging && player.position.y < -2) {
      const room = this.currentRoom() ?? LOBBY;
      player.teleportTo(room.originX, 0, room.originZ, Math.PI);
      this.controls.snapCamera();
    }

    // There used to be a second net here: anyone at ground level inside the
    // mezzanine's rectangle was stood back at the room's origin, because that
    // rectangle was the inside of the gallery's *solid mass* — a pocket a
    // pre-fix save could restore a player into, invisible and pinned. The
    // imperial rework made that rectangle the **colonnade**: open, walkable,
    // and on the room's own axis, so the net was teleporting a child to the
    // middle of the lobby for the crime of walking under her own gallery
    // (found live, 9 Aug 2026 — the axis walk reset at z ≈ −7.5 on every
    // attempt). A stale save restoring inside the old mass region now lands
    // on honest floor, which needs no rescue.
  }

  // ------------------------------------------------------ changing space


  /**
   * **Every doorway in the hotel is one question, asked of the line she just
   * walked**: did that line pass through this door's rectangle?
   *
   * Not "is she standing in it", which is what this used to ask. A band is
   * a couple of metres deep and a walk samples it once a frame, so the point
   * test mostly worked and *occasionally* did not — Jim, playing, 9 August
   * 2026: *"the entry is too hard to trigger… it only occasionally triggers
   * if I step into exactly the right point."* The tower's front door was the
   * worst of them, because the lobby back wall stops her 5.97 m out and the
   * band's outer edge is 6.60 m, so the whole trigger was 0.63 m of reachable
   * depth against a 0.93 m sprint stride (`PLAYER_LONGEST_STEP`): at full
   * pelt through a long frame she could step over the entire doorway.
   *
   * `bandCrossed` (`world/tapSpacing.ts`) is the one owner of the answer, and
   * `player.previousPosition` is the line — which every teleport collapses to
   * a point, so a change of space cannot sweep a segment through some other
   * door on the way. Same reasoning as a swept body against wall
   * tunnelling, asked of the same segment.
   */
  private checkDoorways(visitor: Visitor): void {
    const { player, spaces } = visitor;
    if (this.turnedBackAtHerDoor(visitor)) return;
    if (spaces.settling) return;
    // The path she took this frame, stride by stride on a dash — see
    // `tapSpacing.ts`'s `bandWalkedThrough`.

    // The front door, from the park, is `Hotel.checkTowerDoor`'s: it may have
    // to fetch this whole interior first.
    if (!visitor.inside) return;

    const room = this.roomOf(player);
    if (!room) return;
    // The doorway rectangles themselves are layout data — `hotelDoorBands`,
    // the same list the tap-spacing check holds every zone clear of.
    const bands = hotelDoorBands(room);
    const walkedThrough = (kind: HotelDoorBand['kind']): boolean => {
      const band = bands.find((candidate) => candidate.kind === kind);
      return band !== undefined && bandWalkedThrough(band, player);
    };

    if (room === LOBBY && walkedThrough('exit')) {
      spaces.throughDoor(() => this.leaveToPark(visitor));
      return;
    }
    if (room === CORRIDOR && walkedThrough('suite-door')) {
      // **The lock lives here, not in the lift.** Jim, 7 August 2026: *"go to
      // level 50 before you have your key but not through the door to the
      // room."* Every lift button is now pressable, so a child can ride up and
      // see her own floor; what she cannot do is open her door until reception
      // has given her the key. This is the better place for it by a distance —
      // a refusal at the door happens *at the sign that says what to do next*,
      // where a greyed-out lift button was a dead end three rooms away from
      // any explanation.
      //
      // What she cannot do is *physically* cannot: `suiteLock` is a real wall
      // and this branch is only the words at it. Its band starts a metre
      // further out than the portal's because the wall itself stops her at
      // `halfX − 0.92` (0.3 half-thickness + 0.62 player radius) — a refusal
      // triggered at the portal's own depth would sit beyond her reach, and
      // the door would be a mute invisible wall. Both depths are `layout.ts`'s
      // (`suite-door` and `suite-portal`), so nothing here re-derives one.
      // Her own key: a child who has not checked in is turned back at the
      // door her sister walks through.
      if (!this.flagsOf(this.stayOf(visitor)).hasHotelKey()) {
        this.refuseSuite(visitor);
        return;
      }
      if (walkedThrough('suite-portal')) {
        spaces.throughDoor(() => this.stepThroughDoor(SUITE, SUITE_DOOR_LANDING, visitor));
      }
      return;
    }
    if (room === SUITE && walkedThrough('corridor-door')) {
      spaces.throughDoor(() => this.stepThroughDoor(CORRIDOR, CORRIDOR_SUITE_LANDING, visitor));
    }
  }

  /**
   * One frame of a child who is not player one: her doors, and the net under
   * the world, on her own change of space.
   *
   * **Found standing in a room without having come through a door** (put
   * beside player one by `PlayerSessions.standBeside`), she is taken for
   * inside: that is where she is.
   */
  private updateDoorsOf(visitor: Visitor): void {
    const { player, spaces } = visitor;
    if (spaces.isChanging) return;
    if (!visitor.inside) {
      if (!this.roomOf(player)) return;
      visitor.inside = true;
      this.hotelRoot.visible = true;
      spaces.holdOff();
      return;
    }
    // Asleep: her own jump wakes her (`Player` reads no jump while she is held), and her doors wait.
    const stay = this.stays[visitor.index];
    if (stay?.napping) {
      if (this.actorOf(stay)?.controls?.justPressed('jump')) this.wake(stay);
      return;
    }
    // **Sat at breakfast, her own jump gets her up.** "Leave breakfast" is the
    // fourth chip and only three have a key; player one's way out by key is
    // the game's own (Escape), which a second child has not got. Without this
    // a child on a keyboard or a pad sat down and could never get up.
    if (stay?.seatedAt && this.actorOf(stay)?.controls?.justPressed('jump')) this.standUp(stay);
    if (!player.riding) {
      this.checkDoorways(visitor);
      this.checkWardrobe(visitor);
    }
    // After the door: one with no iris has already put her out on the doormat.
    // flat-ok: the hotel's rooms are their own flat space, every floor at or above y 0; this is under all of them.
    if (visitor.inside && !spaces.isChanging && player.position.y < -2) {
      const room = this.roomOf(player) ?? LOBBY;
      player.teleportTo(room.originX, 0, room.originZ, Math.PI);
      visitor.controls.snapCamera();
    }
  }

  /** Whether some child is inside, in `room`: its lights burn. */
  private someoneIn(room: HotelRoom): boolean {
    const rooms = this.roomsNow;
    for (let i = 0; i < rooms.length; i += 1) if (rooms[i] === room) return true;
    return false;
  }

  /** Where each child {@link childrenAtWardrobe} last answered with stands. */
  private readonly wardrobeChildren: Vector3[] = [];

  /**
   * Where every child in the suite stands, for her wardrobe's doors: they
   * open for any of them. (They were asked only about the child nearest the
   * spot in front of it, and shut on a child dressing inside while the other
   * stood nearer that spot, outside and to one side.) With one player it is
   * her, wherever she is, as the doors were always asked.
   */
  private childrenAtWardrobe(): readonly Vector3[] {
    const visitors = this.occupancy.all;
    const list = this.wardrobeChildren;
    list.length = 0;
    if (visitors.length <= 1) {
      const player = visitors[0]?.player ?? this.player;
      if (player) list.push(player.position);
      return list;
    }
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      if (visitor.inside && this.roomOf(visitor.player) === SUITE) list.push(visitor.player.position);
    }
    return list;
  }

  /**
   * In her own room, walking into her wardrobe opens her clothes — see
   * {@link walkedIntoWardrobe}. Player one's through `Game`'s seam as it
   * always was; another child is handed to {@link onWardrobeOf}.
   */
  private checkWardrobe(visitor: Visitor): void {
    const { player } = visitor;
    if (!visitor.inside || this.roomOf(player) !== SUITE) return;
    if (visitor.index === 0) {
      if (this.onWardrobe && walkedIntoWardrobe(player)) this.onWardrobe();
      return;
    }
    if (!this.onWardrobeOf || !walkedIntoWardrobe(player)) return;
    const actor = this.players?.of(player);
    if (actor) this.onWardrobeOf(actor);
  }

  /**
   * **Where she is dressed, in the world** — inside her wardrobe facing out
   * ({@link SUITE_WARDROBE_DRESSING_SPOT}), and how far in front of her the
   * camera may stand (`ui/DressUpScene.ts`). `null` unless she is in the suite.
   */
  dressingSpot(player: Player | null = this.player): { readonly x: number; readonly y: number; readonly z: number; readonly facing: number; readonly reach: number; readonly out: { readonly x: number; readonly z: number } } | null {
    if (!player || !this.occupancy.of(player)?.inside || this.roomOf(player) !== SUITE) return null;
    // One wardrobe, one child in it at a time: first come, first served. While another is being dressed or is on her way out, nobody else is.
    const all = this.players?.all;
    if (all) for (let i = 0; i < all.length; i += 1) if (all[i]!.player !== player && IN_THE_WARDROBE.has(all[i]!.player.rideHolder?.holding ?? '')) return null;
    const spot = SUITE_WARDROBE_DRESSING_SPOT;
    return {
      x: SUITE.originX + spot.x,
      y: 0,
      z: SUITE.originZ + spot.z,
      facing: spot.facing,
      reach: SUITE_WARDROBE_DRESSING_REACH,
      out: { x: SUITE.originX + SUITE_WARDROBE_STAND.x, z: SUITE.originZ + SUITE_WARDROBE_STAND.z },
    };
  }

  /**
   * The `/wardrobe` deep link: in her bedroom, **already in her wardrobe**,
   * where she is dressed ({@link SUITE_WARDROBE_DRESSING_SPOT}). `Hotel` then
   * opens her clothes as if she had walked in.
   */
  enterDressing(): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.hotelRoot.visible = true;
    // Open, as they are whenever she walks in: shut in, she cannot walk away
    // from its middle, and the put-down moved her aside.
    this.wardrobeDoors?.set(true);
    const spot = SUITE_WARDROBE_DRESSING_SPOT;
    player.teleportTo(SUITE.originX + spot.x, 0, SUITE.originZ + spot.z, spot.facing);
  }

  /**
   * The `/hotel-wardrobe` deep link: in her bedroom, a step in front of her
   * wardrobe, **facing it** — {@link SUITE_WARDROBE_STAND} turned round. One
   * step forward and she is in.
   */
  /**
   * **The pets' wardrobe and the pets choosing at it** — Jim, 20 Dec 2026. The
   * cabinet stands behind her bed (`SUITE_PET_WARDROBE`); the pets' errands to
   * it are `petWardrobe.ts`'s, ticked from {@link animate}.
   */
  private petWardrobeErrands: PetWardrobeErrands | null = null;

  /** Her own wardrobe's doors, once the suite is dressed; also for checks. */
  wardrobeDoors: WardrobeDoors | null = null;

  private dressPetWardrobe(shell: Group): void {
    const cabinet = petWardrobe();
    const foot = petWardrobeFootprint();
    this.props.place(shell, SUITE, cabinet.model, {
      x: (foot.minX + foot.maxX) / 2,
      z: (foot.minZ + foot.maxZ) / 2,
      halfX: (foot.maxX - foot.minX) / 2,
      halfZ: (foot.maxZ - foot.minZ) / 2,
      top: cabinet.top,
      drawn: cabinet.solids,
      what: 'hotel pet wardrobe',
    });
    const stand = SUITE_PET_WARDROBE_STAND;
    const [bedX, bedZ] = SUITE_BED_SPOTS[MIDDLE_BEDROOM_INDEX] ?? [0, 0];
    const room = clearFloorAround(SUITE, bedX, bedZ);
    this.petWardrobeAt = {
      place: { x: SUITE.originX + stand.x, y: 0, z: SUITE.originZ + stand.z, facing: stand.facing, routed: true, browse: true },
      room: {
        minX: SUITE.originX + room.minX,
        maxX: SUITE.originX + room.maxX,
        minZ: SUITE.originZ + room.minZ,
        maxZ: SUITE.originZ + room.maxZ,
      },
    };
    this.petWardrobeErrands = new PetWardrobeErrands(this.petWardrobeAt.place, this.petWardrobeAt.room);
  }

  /** Where the pets stand to choose, and the floor they choose from: one cabinet, kept for each child's own errands. */
  private petWardrobeAt: { readonly place: PetTablePlace; readonly room: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number } } | null = null;

  /**
   * **Each child's pets take their turns at the pets' wardrobe**, out of her
   * own line and into her own save. One cabinet and one pet at it: while a
   * pet of one child's is choosing, the other child's wait their turn.
   * Player one's errands are made with the suite; another child's the first
   * frame she is in the hotel with pets of her own.
   */
  private updatePetWardrobe(dt: number): void {
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      let stay = this.stays[i];
      if (i > 0 && !stay?.errands) {
        const at = this.petWardrobeAt;
        if (!at || !visitor.inside || !this.players?.of(visitor.player)?.parade) continue;
        stay = this.stayOf(visitor);
        stay.errands = new PetWardrobeErrands(at.place, at.room, this.storeOf(stay));
      }
      const errands = i === 0 ? this.petWardrobeErrands : stay?.errands;
      if (!stay || !errands) continue;
      const position = visitor.player.position;
      // Held off, as for a nap, while she sleeps or another child's pet is at the cabinet.
      errands.update(dt, this.paradeOf(stay), position.x, position.z, stay.napping || this.cabinetBusyFor(stay));
    }
  }

  /** Whether a pet of a child other than `stay`'s is on its errand to the cabinet. */
  private cabinetBusyFor(stay: Stay): boolean {
    const { stays } = this;
    for (let i = 0; i < stays.length; i += 1) {
      const other = stays[i];
      if (!other || other === stay) continue;
      if ((i === 0 ? this.petWardrobeErrands : other.errands)?.busy) return true;
    }
    return false;
  }

  /**
   * **The lift's buttons of a child who is not player one** (`ui/LiftChooser.ts`),
   * in her own pane: made the first time her lift has something to show, and
   * her use button is theirs for as long as they are up (calling the lift at
   * its doors, choosing a floor in the car). Player one's panel is `Game`'s.
   */
  private updateLiftButtons(stay: Stay, context: FrameContext): void {
    const actor = this.actorOf(stay);
    const screen = actor?.screen;
    if (!screen) return;
    if (!stay.chooser) {
      if (stay.lift.panelState() === null) return;
      stay.chooser = new LiftChooser(screen.overlay(), stay.lift);
    }
    const { chooser } = stay;
    chooser.update(actor.controls, context.dt);
    if (chooser.showing && !stay.liftButton) stay.liftButton = screen.takeControls({ press: () => chooser.press() });
    else if (!chooser.showing && stay.liftButton) {
      stay.liftButton();
      stay.liftButton = null;
    }
  }

  /** The pets' errands to their wardrobe, for checks; `null` unless it is built. */
  get petWardrobe(): PetWardrobeErrands | null {
    return this.petWardrobeErrands;
  }

  /**
   * The `/hotel-pet-wardrobe` deep link: in her bedroom a couple of strides
   * **west** of the pets' wardrobe, turned to it, and the first pet sent to
   * choose once the line has caught up with her. West, not east: the camera
   * looks from the south-east, so standing east of it put her between the
   * camera and the cabinet (seen in the first headless shot).
   */
  enterPetWardrobeFront(): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.hotelRoot.visible = true;
    const stand = SUITE_PET_WARDROBE_STAND;
    const x = stand.x - 2.1;
    const z = stand.z + 0.5;
    player.teleportTo(SUITE.originX + x, 0, SUITE.originZ + z, Math.atan2(stand.x - x, stand.z - 0.8 - z));
    this.petWardrobeErrands?.soon();
  }

  enterWardrobeFront(): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.hotelRoot.visible = true;
    const stand = SUITE_WARDROBE_STAND;
    player.teleportTo(SUITE.originX + stand.x, 0, SUITE.originZ + stand.z, stand.facing + Math.PI);
  }

  enterLobby(visitor: Visitor | null = this.occupancy.first): void {
    if (!visitor) return;
    const { player } = visitor;
    visitor.inside = true;
    this.hotelRoot.visible = true;
    // Just inside the front door, facing the statue.
    player.teleportTo(
      LOBBY.originX + LOBBY_FRONT_LANDING.x,
      0,
      LOBBY.originZ + LOBBY_FRONT_LANDING.z,
      LOBBY_FRONT_LANDING.facing,
    );
    // The desk's welcome is for a child who has not checked in: her own key.
    if (!this.flagsOf(this.stayOf(visitor)).hasHotelKey()) {
      this.greet();
      // …and the receptionist calls out from the desk a few strides away, so
      // the first words and the room agree about where checking in happens
      // (issue #270 — reception moved into the entrance foyer itself).
      this.say([`${greetingFor(this.deps.clock())}! Come to the desk and check in!`], -1);
    }
  }

  /**
   * **A link's midpoint for the child who is not player one**: into `room`
   * where its door or its lift would set her down (`openArea`, a room's
   * first point), a step to one side if the floor there is clear, so the two
   * do not arrive in one spot.
   */
  enterBeside(visitor: Visitor, room: HotelRoom): void {
    const landing = this.openArea(room)[0] ?? { x: room.originX, z: room.originZ };
    let { x, z } = landing;
    for (const [dx, dz] of [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]] as const) {
      if (!this.physics.standsClear(STANDING_BODY, landing.x + dx, STAND_LIFT, landing.z + dz, { people: false })) continue;
      x = landing.x + dx;
      z = landing.z + dz;
      break;
    }
    visitor.inside = true;
    this.hotelRoot.visible = true;
    visitor.player.teleportTo(x, 0, z, Math.PI);
  }

  /**
   * The `/hotel-bathroom` deep link's landing, mirroring {@link enterLobby}:
   * binds play bounds to the floor room and stands her at the nook's own
   * "Use" spot, facing the pan — derived from `bathroom`'s own fields
   * (`standX/standZ` to `panX/panZ`) rather than a hardcoded yaw, so it stays
   * right if the nook is ever re-tuned.
   */
  /** Whether `room` has a bathroom to land in — `Hotel.requestEnterBathroom`'s refusal. */
  hasBathroom(room: HotelRoom = BREAKFAST): boolean {
    return this.bathrooms.has(room);
  }

  /**
   * The `/hotel-bathroom` family of deep links (#281, extended for the
   * own-room rewrite to reach every floor's bathroom): the midpoint, behind
   * `Hotel.requestEnterBathroom`'s iris. Defaults to `BREAKFAST` (the original
   * link's target, kept stable). Lands facing the pan — the same "Use" stand
   * spot `interactZones` walks her to, read from `this.bathrooms` rather than
   * a second hand-copied literal.
   */
  enterBathroomOf(room: HotelRoom = BREAKFAST): void {
    const bathroom = this.bathrooms.get(room);
    if (bathroom) this.enterFloorBathroom(room, bathroom);
  }

  private enterFloorBathroom(room: HotelRoom, bathroom: Bathroom): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.hotelRoot.visible = true;
    const facing = Math.atan2(
      bathroom.panX - bathroom.standX,
      bathroom.panZ - bathroom.standZ,
    );
    player.teleportTo(room.originX + bathroom.standX, 0, room.originZ + bathroom.standZ, facing);
  }

  /**
   * The other half of {@link requestEnterBreakfast}. Lands her bound to the
   * breakfast room and, whenever a chair is free, already sat down at it —
   * `sitAt` does the pose and sets `seatedAt`, which is what makes
   * `interactZones` offer the `BREAKFASTS` chip row instead of "Have
   * breakfast", so the very row #276 fixes is up on the first frame.
   */
  enterBreakfastRoom(): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.hotelRoot.visible = true;
    // Fixed seating order, same list `interactZones` reads — first chair
    // no guest has been dealt into. `seatGuests` can occupy some of these,
    // so this is never assumed free; if every chair is taken, land her in
    // the room anyway rather than dead-ending the link.
    const chair = this.chairs.find((seat) => seat.room === BREAKFAST && !seat.taken);
    if (chair) {
      this.sitAt(chair);
    } else {
      player.teleportTo(BREAKFAST.originX, 0, BREAKFAST.originZ, 0);
    }
  }

  /**
   * The other half of {@link requestEnterCafe}: sat at `lobby-a-1`. Should
   * that chair ever be gone or taken, the link lands where `/hotel` does —
   * just inside the front door — rather than at some other chair, so it never
   * quietly shows a seat that is not the one it names.
   */
  enterCafe(): void {
    const chair = this.chairs.find((seat) => seat.id === CAFE_LINK_CHAIR);
    if (!chair || chair.taken) {
      this.enterLobby();
      return;
    }
    this.inside = true;
    this.hotelRoot.visible = true;
    this.sitAt(chair);
  }

  /**
   * Lands just inside the suite's own corridor door, facing east down the
   * hall — the exact spot `stepThroughDoor(SUITE, ...)` puts a guest who
   * walked in from `CORRIDOR` (line ~1589), reused rather than re-picked so
   * it is already known not to land inside a wall or a prop. From there the
   * three bedroom doors (and `SUITE_BED_SPOTS`' beds behind them) line the
   * north wall ahead-left, and the lounge door — home to the big telly and
   * its sofa — sits ahead-right: a look down the hall shows
   * the whole doorway layout in one frame rather than one room jammed in a
   * corner.
   */
  enterSuite(): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.hotelRoot.visible = true;
    this.stepThroughDoor(SUITE, SUITE_DOOR_LANDING);
  }

  private leaveToPark(visitor: Visitor | null = this.occupancy.first): void {
    if (!visitor) return;
    visitor.inside = false;
    // Still drawn while the other child is in a room.
    this.hotelRoot.visible = this.occupancy.any;
    const out = this.wayOut();
    visitor.player.teleportTo(out.x, out.y, out.z, out.facing);
  }

  /**
   * **Out through the lobby's front door now, from any room** — the park map's
   * pick from inside (#789): the door's own change of space with the door's own
   * midpoint ({@link leaveToPark}), as if she had walked through it. `then`
   * runs once the iris has opened on her outside — the iris's own `opened`.
   */
  leaveNow(then: () => void, visitor: Visitor | null = this.occupancy.first): boolean {
    if (!visitor || !visitor.inside) return false;
    visitor.spaces.changeTo(() => this.leaveToPark(visitor), undefined, then);
    return true;
  }

  private stepThroughDoor(
    room: HotelRoom,
    landing: { readonly x: number; readonly z: number; readonly facing: number },
    visitor: Visitor | null = this.occupancy.first,
  ): void {
    if (!visitor) return;
    const { player } = visitor;
    player.teleportTo(room.originX + landing.x, 0, room.originZ + landing.z, landing.facing);
  }

  /** The lift's portal hop — same shape as a door, wrapped in its own iris. */
  travelTo(room: HotelRoom, arrived: () => void, visitor: Visitor | null = this.occupancy.first): void {
    if (!visitor) return;
    const { lift } = this.stayOf(visitor);
    // `hop`, not `changeTo` — no `isChanging` flag and no `cancelWalk`, which
    // is what this always did. See `SpaceManager.hop` for why the difference
    // is preserved rather than tidied here. Her own iris: the other child's
    // picture is not closed by her ride.
    visitor.spaces.hop(() => {
      const { player } = visitor;
      // Only while the lift still has her: let off half way (`Player.letGo`,
      // from inside the car), she is wherever its own way off put her, and
      // neither her pose nor the play bounds are the lift's to move.
      if (!player || !lift.holds(player)) return;
      if (player) {
        // Behind the closed iris, like every other space change — posing
        // her before it closed gave a visible cross-space camera whip
        // (reviewer finding 2 on PR #247). The lift keeps the ride pose;
        // only the world jumps. Land in the new room's alcove.
        const x = room.originX - room.halfX - 1.2;
        const z = room.originZ + (room.liftZ ?? 0);
        player.setRidePose(x, 0, z, Math.PI / 2);
      }
      // …and only now does she step out, on this side of the iris.
      arrived();
    });
  }

  // ------------------------------------------------------------- actions

  /**
   * Other children, sat at breakfast — Jim, 7 August 2026: *"some residents SIT
   * at breakfast tables."*
   *
   * ## Why these are not `NpcSystem` residents
   *
   * The hotel's strolling guests are ordinary park NPCs precisely because they
   * *move*: they need the shared body, walk cycle, collision, ground sampler
   * and push-apart, and `NpcCharacter` is all of that (see `HotelGuests.ts`).
   * A diner needs **none** of it. She sits on a known chair, at a known height,
   * facing a known way, and never goes anywhere. Driving her through the crowd
   * system would mean fighting it — a driver whose every intent is "stay
   * exactly here", a body being resolved against the very chair it is sat on,
   * and a ground sampler asked a question about a seat.
   *
   * So a diner is a posed `CharacterModel` and nothing else, the same way the
   * receptionist and the buffet's server are posed keepers. The pose itself is
   * the ferris wheel's (`minigames/ferrisWheel/gondola.ts`): legs forward,
   * arms resting. That is where seating a toy in this game is defined, and
   * copying the four numbers rather than inventing new ones is what makes a
   * child in a gondola and a child at breakfast read as the same child.
   *
   * ## The chair she is on stops being offered
   *
   * `Chair.taken` goes true and `interactZones` skips it, so the player never
   * gets a "Sit down!" chip for a chair that already has somebody in it. The
   * chairs are dealt out here, after every table exists, from a fixed list of
   * ids — so moving a table moves its diner, and deleting one is caught by the
   * lookup finding nothing rather than by a child finding two people in a seat.
   */
  private seatGuests(): void {
    /** Which chairs have somebody in them. Ids, so they follow their tables. */
    const takenChairs: readonly string[] = [
      // The lobby café: one child at the near table, so the corner reads as
      // occupied from the door rather than as furniture.
      'lobby-a-0',
      // Floor 1: three tables of the seven, spread across the room. Never all
      // of them — a breakfast room with every seat full is a breakfast room a
      // child cannot sit down in, and sitting down is the thing she came for.
      'b1-b-1',
      'b1-e-0',
      'b1-g-1',
    ];

    takenChairs.forEach((id, index) => {
      const chair = this.chairs.find((seat) => seat.id === id);
      if (!chair) return;
      chair.taken = true;

      // Its own seeded stream, salted well away from `HotelGuests`' 0x6035 so
      // adding a diner cannot reshuffle a stroller's clothes.
      const rng = new Rng(0x7d10 + index * 613);
      const outfit = rng.pick(DINER_OUTFITS);
      const model = new CharacterModel(
        {
          skin: (KID_SKIN_TONES[rng.int(0, KID_SKIN_TONES.length - 1)] ?? KID_SKIN_TONES[1])!.colour,
          hair: crowdHair(index, rng.unit(), DINER_HAIRS),
          outfit,
          outfitArms: outfit,
          shoe: PALETTE.shoe,
        },
        { hairStyle: rng.pick(DINER_HAIR_STYLES), clothes: crowdClothes(index) },
      );

      // Sat down: legs forward, arms resting on the table. The gondola's own
      // four numbers — see this method's header.
      model.leftLeg.rotation.x = -1.25;
      model.rightLeg.rotation.x = -1.15;
      model.leftArm.rotation.x = DINER_ARMS;
      model.rightArm.rotation.x = DINER_ARMS;
      model.root.position.set(chair.x, CHAIR_SEAT_Y, chair.z);
      model.root.rotation.y = chair.facing;
      model.setExpression('happy');
      // Parented to `hotelRoot`, not to the room's shell: the position above is
      // already in world metres (a `Chair` carries world coordinates, because
      // that is what the interact zones need), and `hotelRoot` is the only node
      // in here with an identity transform. Same rule as the guests'.
      this.hotelRoot.add(model.root);
      const { kind } = BREAKFASTS[index % BREAKFASTS.length]!;
      const bowl = this.layAt(chair, kind);
      this.diners.push({ model, phase: rng.range(0, Math.PI * 2), eating: new Eating(() => model, { quiet: true }), kind, bowl, rest: index * 1.3, face: 'happy' });
    });
  }

  /**
   * Reception hands over the key — the one moment in the hotel a child has
   * *achieved* something, and until QA's note on 6 August the only sign of it
   * was a line of text changing on a sign she had already stopped reading.
   *
   * So three things now happen, all of them things she can see from where she
   * is standing:
   *
   *  - the receptionist beams (and so does she);
   *  - the rainbow inlaid round the statue **flashes**, right in the middle of
   *    the lobby, for {@link CHEER_SECONDS};
   *  - the star over the "yours" door, fifty floors up, comes on for good —
   *    which is the payoff she finds when she gets there.
   *
   * No new asset and no new sound: the ring and the star already existed, and
   * the star's own doc comment in `hotelAssets.ts` asks for exactly this
   * ("brighten its emissive when the suite unlocks").
   */
  private checkIn(by?: Actor): void {
    const stay = this.stayFor(by);
    this.flagsOf(stay).giveHotelKey();
    this.herOf(stay)?.model.setExpression('happy');
    for (const keeper of this.keepers) keeper.setExpression('happy');
    // …and now she is *told* so, out loud. Jim, 7 August 2026: *"good
    // afternoon/morning, here is your key, enjoy your stay etc, maybe a bit
    // longer and more embellished."* The flash and the star fire on the line
    // that hands the key over rather than on the button press, so the
    // celebration lands on the words rather than three sentences before them.
    this.say(checkInLines(this.deps.clock()), 3, by);
  }

  /**
   * Everything the check-in celebration lights up. Split out of
   * {@link checkIn} so the speech can trigger it on the right line.
   */
  private celebrate(): void {
    this.cheer = CHEER_SECONDS;
    this.lightYoursStar(true);
  }

  /**
   * Puts a short script in the receptionist's speech bubble.
   *
   * The bubble is `ui/SpeechBubble.ts` — the same one the park's chatting
   * children use, so this is the game's one way of having somebody say
   * something rather than a second one. Each line is held for a moment
   * proportional to its length and then replaced; when the script runs out the
   * bubble goes away.
   *
   * `cheerAt` is the index of the line the rainbow flash belongs to, or −1 for
   * a script with nothing to celebrate.
   */
  private say(lines: readonly string[], cheerAt: number, by?: Actor): void {
    if (lines.length === 0) return;
    // Whose answer it is, with two playing: it puts away her chip at the desk and not the other child's (`LabelIdentity.owner`).
    const whose = this.receptionBubble.identity;
    if (by && (this.players?.all.length ?? 1) > 1) whose.owner = by.index;
    else delete whose.owner;
    this.speech = { lines, index: 0, timer: lineSeconds(lines[0] ?? ''), cheerAt };
    this.receptionBubble.setText(lines[0] ?? null);
    this.receptionist?.setExpression('happy');
    if (cheerAt === 0) this.celebrate();
  }

  /** One frame of the receptionist's script. */
  private updateSpeech(dt: number): void {
    const speech = this.speech;
    if (!speech) return;
    // She only talks while somebody is in the lobby to hear her — walk out
    // mid-sentence and the bubble stops rather than following you upstairs.
    if (this.players?.shared ? !this.someoneIn(LOBBY) : this.currentRoom() !== LOBBY) {
      this.speech = null;
      this.receptionBubble.setText(null);
      return;
    }
    speech.timer -= dt;
    if (speech.timer > 0) return;
    speech.index += 1;
    const line = speech.lines[speech.index];
    if (line === undefined) {
      this.speech = null;
      this.receptionBubble.setText(null);
      return;
    }
    this.receptionBubble.setText(line);
    speech.timer = lineSeconds(line);
    if (speech.index === speech.cheerAt) this.celebrate();
  }

  /** The star over the suite door: dim while the room is nobody's, lit once it is hers. */
  private lightYoursStar(lit: boolean): void {
    const material = this.yoursStar?.material;
    if (material instanceof MeshToonMaterial) material.emissiveIntensity = lit ? 1.15 : 0.3;
  }

  private greet(): void {
    for (const keeper of this.keepers) keeper.setExpression('happy');
  }

  private wave(by?: Actor): void {
    this.herOf(this.stayFor(by))?.model.setExpression('happy');
    // A returning guest gets a shorter hello — the long one is the check-in,
    // and a hotel that reads you the whole welcome every time you walk past
    // the desk is a hotel you stop walking past.
    this.say(returningLines(this.deps.clock()), -1, by);
  }

  /**
   * **Your door, before it is yours.**
   *
   * No fail state, nothing taken away, no noise: she is eased back a step, the
   * star over the door blinks at her, and the sign on the door says where to
   * go. Jim asked for *"a gentle refusal"* and the star was his own suggestion
   * — it is already the thing that lights up for good the moment reception
   * hands the key over (see {@link checkIn}), so blinking it here makes the
   * two halves of the same story point at each other.
   *
   * Eased back rather than blocked with a collider, which would be a doorway that
   * is solid until a flag flips. A nudge is also simply better — a child who walks into her own door and is
   * stopped dead has met a bug; one who is turned round has met a locked door.
   */
  private refuseSuite(visitor: Visitor, again = false): void {
    if (this.refusing > 0 && !again) return;
    const { player } = visitor;
    visitor.controls.cancelWalk();
    player.teleportTo(
      CORRIDOR.originX + CORRIDOR.halfX - 2.4,
      0,
      CORRIDOR.originZ,
      Math.PI / 2,
    );
    player.model.setExpression('sad');
    this.refusing = REFUSE_SECONDS;
    // Deliberately NOT `SpaceManager.holdOff` here: that gate silences the whole of
    // `checkDoorways`, and granting it on refusal was precisely the hole that
    // let a second push through the doorway unchecked. The wall is the lock;
    // `refusing` alone stops the words repeating every frame.
  }

  /**
   * **The lock, for a child without her key once the wall is down.** The
   * lock is one wall in the one collision world, and it comes down with the
   * first key in the park ({@link anyoneHasKey}): after that nothing solid
   * stands between the other child and the doorway, and {@link refuseSuite}'s
   * words run once in {@link REFUSE_SECONDS}, so her second push went out
   * through the gap and off the floor (watched, 1 Jan 2027: 4 m past the end
   * wall, caught by the net, again on every push).
   *
   * So this asks where she **is**, not what she crossed and not a timer:
   * past where the wall's face stopped her, without her key, she is turned
   * back, every time. With the wall up (one player without her key) the wall
   * does it and this is one comparison; with her key it is three.
   */
  private turnedBackAtHerDoor(visitor: Visitor): boolean {
    if (this.suiteLockSolid || !visitor.inside) return false;
    const { x, z } = visitor.player.position;
    const fromEnd = x - (CORRIDOR.originX + CORRIDOR.halfX);
    if (fromEnd <= -SUITE_LOCK_REACH || fromEnd > SUITE_LOCK_BEYOND || Math.abs(z - CORRIDOR.originZ) > CORRIDOR.halfZ + 1) return false;
    if (this.flagsOf(this.stayOf(visitor)).hasHotelKey()) return false;
    this.refuseSuite(visitor, true);
    return true;
  }

  /**
   * The "Go in!" chip on her own door — the same portal hop the doorway
   * trigger makes, offered as a button so the sign is selectable at all
   * (see the zone in {@link interactZones}).
   */
  private enterSuiteThroughDoor(by?: Actor): void {
    const visitor = this.visitorOf(this.stayFor(by));
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return;
    visitor.spaces.changeTo(() => this.stepThroughDoor(SUITE, SUITE_DOOR_LANDING, visitor));
  }

  /**
   * The keyless "Where is my key?" chip: the star over the door blinks — the
   * same star the check-in lights for good — and the sign underneath is
   * already saying "get your key at reception!". No teleport, no refusal
   * noise: she asked a question and the door winked at her.
   */
  private blinkYoursStar(): void {
    if (this.refusing > 0) return;
    this.refusing = REFUSE_SECONDS;
  }

  private sitAt(chair: Chair, by?: Actor): void {
    const stay = this.stayFor(by);
    const player = this.herOf(stay);
    // First come, first served: the other child may have sat down since the chip was drawn.
    if (!player || player.riding || chair.taken || this.satByOther(chair, stay)) return;
    player.beginRide(this.chairHolderOf(stay));
    player.setRidePose(chair.x, CHAIR_SEAT_Y, chair.z, chair.facing);
    stay.seatedAt = chair.id;
  }

  /** Whether a child other than `stay`'s is sat in `chair`. */
  private satByOther(chair: Chair, stay: Stay): boolean {
    const { stays } = this;
    for (let i = 0; i < stays.length; i += 1) {
      const other = stays[i];
      if (other && other !== stay && other.seatedAt === chair.id) return true;
    }
    return false;
  }

  /** Whether a child other than `stay`'s is asleep in `bed`. */
  private sleptInByOther(bed: Bed, stay: Stay): boolean {
    const { stays } = this;
    for (let i = 0; i < stays.length; i += 1) {
      const other = stays[i];
      if (other && other !== stay && other.nappingAt === bed) return true;
    }
    return false;
  }

  /** Whether a child other than `stay`'s is stood looking at `art`. */
  private lookedAtByOther(art: object, stay: Stay): boolean {
    const { stays } = this;
    for (let i = 0; i < stays.length; i += 1) {
      const other = stays[i];
      if (other && other !== stay && other.lookingAt === art) return true;
    }
    return false;
  }

  /**
   * **The hotel's light dims for a nap only when nobody in it is awake**: a
   * child asleep, and every child who is in the hotel asleep with her. One
   * napping must not put the lights out on the other (the rig is the whole
   * hotel's). With one player: while she naps.
   */
  private everyoneHereSleeps(): boolean {
    const visitors = this.occupancy.all;
    if (visitors.length === 0) return this.napping;
    let asleep = false;
    for (let i = 0; i < visitors.length; i += 1) {
      if (this.stays[i]?.napping) asleep = true;
      else if (visitors[i]!.inside) return false;
    }
    return asleep;
  }

  /**
   * Whoever sits at breakfast is held by this — and let go by getting up, the
   * food shot cut short first so its camera does not outlive the meal. Each
   * child's own: it lets go of her seat and nobody else's.
   */
  private chairHolderOf(stay: Stay): RideHolder {
    return (stay.chairHolder ??= {
      holding: 'a breakfast chair',
      letGo: () => {
        if (stay.moment === 'food') stay.cine.cancel();
        this.standUp(stay);
      },
      // A chair, not a ride: her line stays out, as at every meal.
      companion: 'not a ride',
    });
  }

  /**
   * A nap is let go by waking up — the same wake a tap or a hop gives. Not a
   * ride: her pets go to their own beds (`sendPetsToBed`).
   */
  private bedHolderOf(stay: Stay): RideHolder {
    return (stay.bedHolder ??= { holding: 'a hotel bed', letGo: () => this.wake(stay), companion: 'not a ride' });
  }

  /** A bowl on the table in front of a chair. */
  private layAt(chair: Chair, kind: BreakfastKind): Breakfast {
    const breakfast = layBreakfast(this.kit, kind);
    breakfast.root.position.set(chair.x + Math.sin(chair.facing) * BOWL_REACH, TABLE_TOP, chair.z + Math.cos(chair.facing) * BOWL_REACH);
    this.hotelRoot.add(breakfast.root);
    return breakfast;
  }

  private standUp(stay: Stay = this.mine): void {
    const player = this.herOf(stay);
    if (!player) return;
    // Her cereal's shot does not outlive the meal, however she got up (her
    // own chips are live through it when her picture is a half).
    if (stay.moment === 'food') stay.cine.cancel();
    player.eating.stop();
    const chair = this.chairs.find((seat) => seat.id === stay.seatedAt);
    stay.seatedAt = null;
    // Up where she sat, on the floor — and nothing breakfast-specific about
    // where that leaves her. The seat is inside the chair and within her
    // table's reach, and on the lobby café's middle and wall-side chairs the
    // resolver used to escort her out of both into a strip between the tables
    // and the west wall that no child could walk out of (Jim, 17 Oct 2026).
    // `endRide`'s put-down rule (`world/dismount.ts`) is what refuses that now,
    // for every seat in the game: it puts her on the nearest clear floor that
    // reaches the room.
    const seat = chair ?? player.position;
    player.endRide({ x: seat.x, y: 0, z: seat.z, facing: chair?.facing ?? player.facing });
    // Breakfast is over: the bowls and the pet go with it. Hidden rather than
    // disposed — she may sit straight back down, and rebuilding a pet to eat a
    // second bowl of cereal is three models for one child changing her mind.
    if (stay.feast) {
      stay.feast.bowl.visible = false;
      stay.feast.pet.root.visible = false;
      stay.feast.petBowl.visible = false;
    }
  }

  /**
   * **Breakfast, as a moment rather than a menu item.**
   *
   * Jim, 7 August 2026: a bowl appears in front of her, the camera eases in on
   * her eating happily for a couple of seconds, and her own pet trots over,
   * sits down and eats out of its bowl beside her.
   *
   * Choosing a cereal used to set a happy face and nothing else — which is to
   * say the one thing a child came to the breakfast room to *do* had no
   * result. This is the result.
   *
   * Everything here is built on first use and then kept: the pet, its bowl and
   * her bowl are three objects for the life of the hotel, not three per
   * mouthful. The shot itself is `hotel/cinematic.ts`, the same mechanism the
   * pictures and the windows use.
   */
  private eat(kind: BreakfastKind, by?: Actor): void {
    const stay = this.stayFor(by);
    const player = this.herOf(stay);
    const chair = this.chairs.find((seat) => seat.id === stay.seatedAt);
    if (!player || !chair) {
      player?.model.setExpression('happy');
      return;
    }

    // A second bowl chosen while the first one's shot is still up: that shot ends first, properly.
    if (stay.moment === 'food') stay.cine.cancel();
    // Rebuilt per cereal because which one she chose is the whole point of
    // choosing, and it empties with every spoonful.
    stay.feast?.bowl.removeFromParent();
    const breakfast = this.layAt(chair, kind);
    const bowl = breakfast.root;
    player.eating.start(`breakfast.${kind}`, breakfast.eaten);

    // The pet, and its own bowl, beside her chair and a little to one side so
    // it is not between her and the table.
    const side = chair.facing + Math.PI / 2;
    const petX = chair.x + Math.sin(side) * 1.15;
    const petZ = chair.z + Math.cos(side) * 1.15;
    const pet = stay.feast?.pet ?? this.feastPet(stay);
    // In what it has on today: the same body comes to every breakfast.
    const worn = stay.feastDressed;
    if (worn) {
      const outfit = outfitToDraw(this.storeOf(stay).get().inventory.find((item) => item.uid === worn.uid)?.outfit);
      worn.clothes?.remove();
      worn.clothes = outfit ? wearOutfit(worn.fit, outfit) : null;
    }
    const petBowl = stay.feast?.petBowl ?? new Group();
    if (!stay.feast) {
      petBowl.add(createPetBowl(this.kit).root);
      this.hotelRoot.add(pet.root, petBowl);
    }
    petBowl.position.set(
      petX + Math.sin(chair.facing) * 0.5,
      0,
      petZ + Math.cos(chair.facing) * 0.5,
    );

    stay.feast = {
      pet,
      petBowl,
      bowl,
      // It trots in from a little way behind her, so it is seen to arrive.
      fromX: petX - Math.sin(chair.facing) * 3.4,
      fromZ: petZ - Math.cos(chair.facing) * 3.4,
      toX: petX,
      toZ: petZ,
      facing: chair.facing,
      t: 0,
    };
    pet.root.visible = true;
    petBowl.visible = true;

    stay.moment = 'food';
    stay.closeUp = new CloseUp();
    stay.cine.play(this.foodShotFor(chair), () => {
      stay.closeUp?.end();
      stay.closeUp = null;
      stay.moment = null;
    });
  }

  /**
   * The breakfast push-in for one chair — a shot over her shoulder to a spot
   * above the table, looking back at her over her cereal. A long-ish lens
   * (30°) so the room behind her compresses and she is unmistakably the
   * subject.
   *
   * A method rather than inline in {@link eat} because `check:hotel` measures
   * every one of these (via {@link cinematicShots}) against
   * `MIN_SHOT_DISTANCE` and the room's own walls.
   */
  private foodShotFor(chair: Chair): Shot {
    // **Everything in the chair's own frame.** The first version offset the
    // end pose `+0.9` on world X *and* world Z, which is a different shot for
    // every facing — for chairs facing south-west it landed ~1.06 m from the
    // diner, inside her head (Jim, live play, 7 Aug 2026). Forward and side
    // are the chair's, so every table in the hotel gets the same framing.
    const forwardX = Math.sin(chair.facing);
    const forwardZ = Math.cos(chair.facing);
    const sideX = Math.sin(chair.facing + Math.PI / 2);
    const sideZ = Math.cos(chair.facing + Math.PI / 2);
    // Framed on her chest, not over her head: she sits at CHAIR_SEAT_Y and a
    // seated child's chest is about 0.55 m above the seat.
    const chestY = CHAIR_SEAT_Y + 0.55;
    // **From her free side, not across the table.** "Across the table" was
    // the second draft, and watching it run found the flaw: the opposite
    // chair often holds a seated diner (`seatGuests`), and 1.9 m ahead is
    // exactly that seat — the shot ended inside the *neighbour's* face. The
    // pet trots in on `facing + PI/2`, so the camera stands on the other
    // side (`-side`), a touch ahead of her: her face three-quarters on, the
    // bowl in front of her, and the pet arriving in the background.
    // 2.7 m out through a 40° lens frames ~1.9 m at her — the whole seated
    // child, her bowl and the pet, not a face-filling close-up: these kids
    // are chibi-proportioned (the head is half the body), so a tight
    // portrait lens on a chair is all head (watched in the browser, twice).
    return {
      from: 'here',
      to: new Vector3(
        chair.x + forwardX * 0.9 - sideX * 2.4,
        1.7,
        chair.z + forwardZ * 0.9 - sideZ * 2.4,
      ),
      lookAt: new Vector3(chair.x, chestY, chair.z),
      easeSeconds: FOOD_EASE_SECONDS,
      holdSeconds: FOOD_HOLD_SECONDS,
      fov: 40,
    };
  }

  /**
   * The "Look!" shot for one painting — see {@link lookAtArt}, and
   * {@link cinematicShots} for why it is a method.
   */
  private artShotFor(art: (typeof this.artworks)[number]): Shot {
    return {
      from: 'here',
      to: new Vector3(
        art.x + art.normalX * ART_VIEW_DISTANCE,
        art.y,
        art.z + art.normalZ * ART_VIEW_DISTANCE,
      ),
      lookAt: new Vector3(art.x, art.y, art.z),
      easeSeconds: 1.1,
      holdSeconds: null,
      fov: ART_VIEW_FOV,
    };
  }

  /**
   * Every close-up shot the hotel can produce, one per chair and one per
   * painting, exactly as the game would play them.
   *
   * **Public because `check:hotel` asserts on it** — the alternative is the
   * check recomputing the end-pose formula from the same inputs, which is a
   * check that agrees with a copy of the code rather than with the code. The
   * bug this guards against was real: the old end pose was offset in *world*
   * axes rather than the chair's own, so chairs facing south-west put the
   * lens inside the diner's head (Jim, live play, 7 Aug 2026).
   */
  get cinematicShots(): readonly { readonly id: string; readonly room: HotelRoom; readonly shot: Shot }[] {
    return [
      ...this.chairs.map((chair) => ({
        id: `food-${chair.id}`,
        room: chair.room,
        shot: this.foodShotFor(chair),
      })),
      ...this.artworks.map((art) => ({
        id: `art-${art.id}`,
        room: art.room,
        shot: this.artShotFor(art),
      })),
    ];
  }

  /**
   * The pet trotting over, sitting, and eating — one frame of it.
   *
   * Driven off the shot's own clock rather than a timer of its own, so the
   * arrival lands inside the push-in rather than before or after it whatever
   * the ease is retuned to. It uses the pets' own `setWalkPhase`, which is the
   * same walk every pet in the park has.
   */
  private updateFeast(stay: Stay, dt: number, elapsed: number): void {
    const { feast } = stay;
    if (!feast) return;
    feast.t += dt;

    const walk = Math.min(1, feast.t / FOOD_TROT_SECONDS);
    const eased = walk * walk * (3 - 2 * walk);
    feast.pet.root.position.set(
      feast.fromX + (feast.toX - feast.fromX) * eased,
      0,
      feast.fromZ + (feast.toZ - feast.fromZ) * eased,
    );
    feast.pet.root.rotation.y = feast.facing;

    if (walk < 1) {
      // Trotting: a brisk stride, and a body that bobs with it.
      feast.pet.setWalkPhase(elapsed * 9, 1);
      return;
    }
    // Arrived: sat down, head dipping into the bowl. No stride — the bob alone
    // is the pets' own idle, and dipping is one rotation on the head.
    feast.pet.setWalkPhase(elapsed * 2.2, 0);
    feast.pet.head.rotation.x = 0.5 + Math.sin(elapsed * 4.5) * 0.28;
  }

  /**
   * **Lies her down in `bed`, and sends every pet she has to its own bed**,
   * walking there and climbing in.
   *
   * Sleep — visibly, in the bed (Jim, 8 August 2026: *"they should lie in a
   * bed visibly with a blanket on them"*).
   *
   * **One recline, not two.** The first version set the shared `'reclined'`
   * posture *and* pitched the whole player group −π/2 — the model root's own
   * −1.35 recline stacked on top made ≈ −167°, folding her backwards through
   * the mattress: `check:hotel` probe 16 measured her head 0.64 m below the
   * floor. `applyRidePose` is the game's one owner of "lying on your back", so
   * the group stays upright and only the posture lies her down.
   *
   * **And the posture is `'sleeping'`, not the slide's `'reclined'`** — Jim,
   * live play, 21 Aug 2026: *"the player's character doesn't close their eyes
   * when in bed, and clips into the sheets."* Both halves of that were the
   * same mistake, reusing a *slide* pose in a *bed*: `'reclined'` is
   * deliberately propped up at −1.35 with the arms thrown back over the head,
   * which measured out at forearms 1.28 m and knees 1.05 m against a quilt
   * whose top face is 0.97 m — elbows and knees straight up through the
   * bedclothes. `'sleeping'` (`entities/ridePose.ts`) is flat at −π/2 with her
   * arms at her sides, and `Player.sleeping` holds her eyes shut through the
   * blink clock that was overwriting the old one-shot `setExpression('blink')`
   * inside a frame. Probe 16 measures the drape and the eyes rather than
   * taking this paragraph's word for it.
   *
   * The sleeping pose swings her whole length back from her feet (the root
   * origin). Feet at {@link NAP_FEET_Z} on a 2 m bed put her head at −0.75: on
   * the pillow, which the bed asset authors at the −Z end, with the tucked
   * blanket (built with the bed, hidden until now) over her body and her face
   * in the open air.
   *
   * **The pets go to sleep too, all together, each in her own bed** — issue
   * #275, Jim's direct ask: *"when the player sleeps, all pets should also
   * go to sleep."* They are not *already* in those beds, and that is bug 1 of
   * the same 21 Aug report: a bed stands empty until this moment, and its pet
   * trots into it now, in step with her — see {@link sendPetsToBed}. It does
   * not matter which of the three bedrooms she napped
   * in; {@link napping} is one room-wide flag already (it is what disables
   * every other bed's own "Have a sleep" chip while it runs), so every pet
   * bed answers to it rather than only the one nearest her.
   *
   * **The room itself joins in** — issue #279's own follow-up (Jim, 18 Aug
   * 2026): the light dims, "Z" glyphs rise off her and every pet bed, and the
   * sky visible over the open wall line switches from whatever it was to a
   * real night. None of that is started here: this method only sets the
   * flag, and {@link update}'s own `updateNapDim` / `updateNapGlyphs` read
   * `napping` fresh every frame — the same "one flag, several readers" shape
   * the pets' sleep already uses, rather than a second thing this method has
   * to remember to switch on and back off. The sky is the odd one out: it is
   * not this class's own state at all, but `World`'s — see {@link isNapping}.
   *
   * **Runs until {@link wakeNap} ends it — no timer.** Jim, 24 Aug 2026:
   * *"make them stay in the bed until the player gets them out."*
   */
  private nap(bed: Bed, by?: Actor): void {
    const stay = this.stayFor(by);
    const player = this.herOf(stay);
    // One child to a bed: first come, first served.
    if (!player || player.riding || this.sleptInByOther(bed, stay)) return;
    player.beginRide(this.bedHolderOf(stay));
    player.ridePosture = 'sleeping';
    player.sleeping = true;
    player.setRidePose(bed.x, BED_MATTRESS_TOP + NAP_LIE_HEIGHT, bed.z + NAP_FEET_Z, 0);
    bed.blanket.visible = true;
    stay.napping = true;
    stay.nappingAt = bed;
    if (stay.index === 0) {
      this.sendPetsToBed(bed.bedIndex);
      return;
    }
    // A child who is not player one: her own pets to the beds that are free,
    // her own Zs, and her own use button to wake up with (player one's are a
    // tap, a click or a hop, through `Game`).
    this.sendHerPetsToBed(stay, bed.bedIndex);
    this.giveNapGlyphs(stay);
    stay.wakeButton = this.actorOf(stay)?.screen?.takeControls({ press: () => this.wake(stay) }) ?? null;
  }

  /**
   * Ends an in-progress nap right now, standing her — and every asleep pet —
   * back up.
   *
   * Issue #279's own follow-up, Jim 24 Aug 2026: *"make them stay in the bed
   * until the player gets them out (no timer to wake them up). Tapping
   * anywhere, clicking anywhere, or hitting the jump key wakes them."* There
   * are exactly two callers, one per half of that sentence:
   *
   *  - `Game.ts`'s `onTap` handler, checked before anything else it does —
   *    a tap or a click, touch and mouse alike, since `PointerControls`
   *    already folds both into the one `onTap` signal;
   *  - {@link update}'s own `jump` read, since `Player` never sees that press
   *    at all while she is riding (this nap included) — see `update`'s own
   *    comment on why the two cannot race.
   *
   * A safe no-op when nobody is actually napping, so both callers can fire it
   * unconditionally rather than checking {@link isNapping} themselves first
   * — the same shape `dismissView` already uses for its own "any press"
   * exit, guarded on `cine.dismissible` rather than on this flag.
   */
  wakeNap(player?: Player): void {
    const visitor = player ? this.occupancy.of(player) : this.occupancy.first;
    const stay = visitor ? this.stays[visitor.index] : this.mine;
    if (stay) this.wake(stay);
  }

  /** Ends `stay`'s nap: her, and the pets that went to bed with her. Nobody else's. */
  private wake(stay: Stay): void {
    const player = this.herOf(stay);
    if (!stay.napping || !stay.nappingAt || !player) return;
    const bed = stay.nappingAt;
    stay.napping = false;
    bed.blanket.visible = false;
    stay.nappingAt = null;
    stay.wakeButton?.();
    stay.wakeButton = null;
    // `endRide` stands the model back up itself and opens her eyes again (it
    // clears `sleeping`); the group was never pitched (see `nap` — the
    // posture owns the recline). Up on the mattress where her feet were, the
    // way she always got up: a bed is soft, its own floor, and open on its
    // sides — and the put-down rule checks exactly that rather than trusting it.
    player.endRide({ x: bed.x, y: BED_MATTRESS_TOP, z: bed.z + NAP_FEET_Z, facing: 0 });
    player.model.setExpression('happy');
    // The pets get up together too, and go back to being out and about
    // rather than standing in bed — the other half of `nap`'s issue #275
    // hookup, and of 21 Aug's bug 1. See `standPetsDown`.
    if (stay.index === 0) this.standPetsDown();
    else this.standHerPetsDown(stay);
  }

  // ------------------------------------------------------------- queries

  /** The room player one is standing in, from where she is: null in the park. */
  currentRoom(): HotelRoom | null {
    const player = this.player;
    return player ? this.roomOf(player) : null;
  }

  /** The room `player`, either child, is standing in, from where she is: null in the park. */
  private roomOf(player: Player): HotelRoom | null {
    const space = spaceAt(player.position.x, player.position.z);
    if (space === SPACE_GARDEN) return null;
    return roomFor(space);
  }

  // ------------------------------------------------------------- builders

  /** The doorway frame round the lobby's front door, once the lobby is built. */
  private lobbyExitFrame: PlacedDoorFrame | null = null;

  /** The doorway frame round the lobby's way out to the park (`doorFrames.ts`). */
  get exitDoorFrame(): PlacedDoorFrame {
    if (!this.lobbyExitFrame) throw new Error('Hotel: the lobby has no doorway frame — its south gap is gone');
    return this.lobbyExitFrame;
  }

  /**
   * **The room's ceiling**, over its floor plate (the apron past the walls and the walls themselves) and the lift alcove that hangs off
   * its west wall, from the room's own layout; its wall top is the room's `wallHeight`.
   */
  private addRoomCeiling(room: HotelRoom): void {
    const { westEdge, eastEdge } = floorPlateX(room);
    const alcove = room.liftZ !== null ? -room.halfX - LIFT_ALCOVE_DEPTH - 0.2 : Infinity;
    addCeiling(this.physics, {
      space: room.space,
      minX: room.originX + Math.min(westEdge, alcove),
      maxX: room.originX + eastEdge,
      minZ: room.originZ - room.halfZ - 0.6,
      maxZ: room.originZ + room.halfZ + 0.6,
      floorY: 0,
      wallTop: room.wallHeight,
    });
  }

  private buildRoomShell(room: HotelRoom): void {
    const shell = new Group();
    shell.name = `hotel:${room.space}`;
    shell.position.set(room.originX, 0, room.originZ);
    this.hotelRoot.add(shell);

    // The floor plate, in this floor's own colour, with a soft emissive lift
    // so an open-topped room at night is cosy rather than cave-dark.
    //
    // **Its west apron stops short of the lift alcove.** The plate used to
    // run 0.6 m past every wall, and under the alcove that put its top face
    // at exactly the lift car's own floor height — y = 0 against y = 0,
    // measured by probe 17 as a genuine z-fight. The pullback tucks the edge
    // under the west wall's band, so nothing shows and nothing fights; the
    // car's own floor plate (`fitLiftAlcove`) is the floor there.
    const { westEdge, eastEdge } = floorPlateX(room);
    const floor = solid(
      new Mesh(
        new BoxGeometry(eastEdge - westEdge, 0.5, room.halfZ * 2 + 1.2),
        interiorMaterial(room.theme.floor),
      ),
    );
    floor.position.set((westEdge + eastEdge) / 2, -0.25, 0);
    shell.add(floor);
    // The floor she stands on is the slab she sees (#891). Under the lift
    // alcove it is the car's own floor plate (`fitLiftAlcove`).
    this.physics.solid(floor, 'mesh', 'hotel floor');

    // **Every wall of the room is one skin** (Jim, 29 Dec 2026): the outer
    // walls, the lift alcove's, the partitions and the suite's rainbow are said
    // as blocks, and `joinedWalls.ts` draws the outside of all of them
    // together. Each is its own solid, so what holds her is what is drawn.
    const walls = new RoomWalls();
    const hides = (side: 'north' | 'south' | 'east' | 'west'): boolean => room.nearWallsHidden === true && (side === 'south' || side === 'east');
    const sides = [
      { side: 'north' as const, along: 'x' as const, at: -room.halfZ, end: room.halfX },
      { side: 'south' as const, along: 'x' as const, at: room.halfZ, end: room.halfX },
      { side: 'west' as const, along: 'z' as const, at: -room.halfX, end: room.halfZ },
      { side: 'east' as const, along: 'z' as const, at: room.halfX, end: room.halfZ },
    ];
    for (const { side, along, at, end } of sides) {
      const gap = room.gaps[side];
      // The shared span arithmetic — `world/wallRuns.ts`, the same owner the
      // castle's storeys use.
      const spans = segmentsMinusGaps(-end, end, gap ? [gap] : []);
      // Every pane this side declares, clipped to the wall's own solid spans
      // — so a window can never end up floating across a doorway, and
      // `layout.ts` never has to repeat where the doorways are. Panes clip to
      // the *logical* spans, never the corner-closed ones — a pane slid past
      // the room's half-extent would glaze the inside of a corner pillar.
      this.glazeWall(shell, room, side, spans);
      // North and south take the corners — `wallRuns.ts`'s rule.
      // West and east run to the corner's far face as well, where the wall
      // they meet is drawn when they are: their solids end where the drawing does.
      const reach = (z: 'north' | 'south'): number => (hides(z) === hides(side) ? WALL_HALF_DEPTH : 0);
      const cornered = along === 'x'
        ? cornerClosedSpans(spans, -end, end, WALL_HALF_DEPTH)
        : spans.map(([a, b]) => [a === -end ? a - reach('north') : a, b === end ? b + reach('south') : b] as const);
      // The lobby's south wall is drawn back from the front door by the
      // doorway frame's posts, which stand where its ends were (`doorFrames.ts`).
      const drawn = room === LOBBY && side === 'south' && gap ? drawnClearOfFrame(cornered, gap, 'hotel') : cornered;
      // **Hidden, not shortened, not faded.** Every wall is `room.wallHeight`
      // tall (issue #307: *"extend the walls upwards"*); the two the camera
      // looks through are not drawn in a room that says so
      // (`HotelRoom.nearWallsHidden`), and are as solid as any other.
      const hidden = hides(side);
      const rainbow = room === SUITE ? suiteRainbow(side) : [];
      for (const [a, b] of drawn) {
        if (b - a < 0.05) continue;
        const block = wallSpan({ along, at, half: WALL_HALF_DEPTH, top: room.wallHeight, colour: room.theme.wall, lift: INTERIOR_LIFT }, a, b);
        walls.add([block, ...rainbow], 'hotel wall', hidden ? 'hidden' : 'shown');
      }
    }

    // **The front door's doorway frame** (Jim, 11 Nov 2026): painted wood
    // trim round the lobby's way out to the park, in the south wall the camera
    // looks through — so a child can see where the door is.
    const exitGap = room === LOBBY ? room.gaps.south : undefined;
    if (exitGap) {
      const frame = buildDoorFrame(this.frames, 'hotel', { minX: exitGap[0], maxX: exitGap[1], z: room.halfZ, floorY: 0 });
      shell.add(frame.group);
      this.lobbyExitFrame = { frame, solid: doorFrameSolid(this.physics, frame), originX: room.originX, originZ: room.originZ, originY: 0 };
    }

    // The lift alcove: three walls poking out of the west gap, so the "car"
    // is a little crystal room of its own.
    if (room.liftZ !== null) {
      const back = -room.halfX - LIFT_ALCOVE_DEPTH;
      const look = { half: 0.2, top: room.wallHeight, colour: room.theme.trim, lift: INTERIOR_LIFT };
      // The back wall runs its own half-thickness past each side wall, closing the alcove's outer corners.
      walls.add([wallSpan({ along: 'x', at: room.liftZ - 1.7, ...look }, back, -room.halfX)], 'hotel wall', 'lift');
      walls.add([wallSpan({ along: 'x', at: room.liftZ + 1.7, ...look }, back, -room.halfX)], 'hotel wall', 'lift');
      walls.add([wallSpan({ along: 'z', at: back, ...look }, room.liftZ - 1.9, room.liftZ + 1.9)], 'hotel wall', 'lift');
      this.fitLiftAlcove(shell, room, room.liftZ);
    }

    if (room.mezzanine) this.buildMezzanine(shell, room, room.mezzanine);
    if (room.partitions) this.partitionRoom(walls, room, room.partitions);
    walls.build(shell, this.physics);
  }

  /**
   * Internal walls, turning one room into several — the suite's three bedrooms
   * and its lounge (Jim, 7 August 2026).
   *
   * Exactly the same span arithmetic `buildRoomShell` already does for the
   * outer walls' doorways, which is why it looks familiar: a run, minus the
   * doorways, is a list of solid spans, and each span is one box and one
   * collider. Doing it the same way is the point — a partition is a wall, and
   * a second way of building walls is a second place for a doorway to end up
   * in the wrong place.
   *
   * These are **not** open at the top and they *are* solid, but they are
   * shorter than the room (see `SUITE_PARTITION_HEIGHT`), because every one of
   * them stands between the camera and something.
   */
  private partitionRoom(
    walls: RoomWalls,
    room: HotelRoom,
    partitions: readonly SuitePartition[],
  ): void {
    const height = SUITE_PARTITION_HEIGHT;
    const half = SUITE_DOOR_WIDTH / 2;

    for (const wall of partitions) {
      // Its ends are given as the crossing wall's centre line; it goes on to
      // that wall's far face, so where two partitions' ends meet the corner is whole.
      const { along, at, from, to } = wall;
      const gaps = wall.doors.map((door) => [door - half, door + half] as const);
      for (const block of wallRun({ along, at, from, to, past: SUITE_PARTITION_HALF, half: SUITE_PARTITION_HALF, gaps, top: height, colour: room.theme.wall, lift: INTERIOR_LIFT })) {
        walls.add([block], 'hotel partition');
        // Guests never come in here (the suite is yours — `HotelGuests`' roster
        // says so), but the keep-out is registered anyway: it costs one entry
        // and it means a future roster change cannot put somebody in a wall.
        this.props.footprint(room, {
          x: (block.minX + block.maxX) / 2,
          z: (block.minZ + block.maxZ) / 2,
          halfX: (block.maxX - block.minX) / 2,
          halfZ: (block.maxZ - block.minZ) / 2,
          top: height,
          solid: false,
        });
      }
    }
  }

  /**
   * Everything that makes a hole in the west wall look like a lift: the
   * architrave, the car behind it, two sliding leaves, and the pointer dial
   * over the top.
   *
   * Jim, 7 August 2026: *"no doors, no floor and also no lift to speak of"* —
   * the alcove was three collision walls and a teleport.
   *
   * **The assembly itself now lives in `world/lift/LiftAlcove.ts`**, because
   * the castle's lift had the same complaint two ticket-months later (#450) and
   * a second copy of it would have been this codebase's most-cited defect all
   * over again. The hole this file cuts (`gaps.west`, 3.2 m) is what the 3.28 m
   * architrave was measured against, and that has not changed; what moved out is
   * the arithmetic that puts four authored parts on a wall, which is the same
   * arithmetic in every building.
   *
   * `yaw = +π/2` because these alcoves are in a **west** wall and open towards
   * +X. That single number is the whole of what differs from the castle's.
   */
  private fitLiftAlcove(shell: Group, room: HotelRoom, liftZ: number): void {
    const alcove = new LiftAlcove({
      wallX: -room.halfX,
      wallZ: liftZ,
      yaw: Math.PI / 2,
      topOfScale: TOP_STOREY,
      // Only the floors that exist, and not Floor 1: at fifty storeys of scale
      // its label lands on top of the ground floor's.
      labels: [
        { at: 0, text: 'G' },
        { at: 12, text: '12' },
        { at: 33, text: '33' },
        { at: 50, text: '50' },
      ],
    });
    shell.add(alcove.root);
    this.alcoves.push({ room, alcove });
    // **The car is a room that never moves** (a portal lift: `HotelLift`), so
    // its floor — the alcove's only floor, the room's slab stops at the wall —
    // its walls and its rail are solid as drawn, and so are the architrave
    // and its sill. The sliding leaves are each a moving solid, posed by its
    // own drawing at every step: shut, they close the car whenever she can
    // walk up to it; they part only once she is being drawn in (her body is
    // then out of the world), and close behind her as she is stepped out.
    // The dial is trim on the wall over her head.
    const parts = (...names: string[]): Object3D[] =>
      names.map((name) => {
        const part = alcove.root.getObjectByName(name);
        if (!part) throw new Error(`HotelInterior: the lift alcove has no '${name}'`);
        return part;
      });
    this.physics.solid(parts('lift-car-floor', 'lift-car', 'lift-car-rail'), 'mesh', 'hotel lift car');
    this.physics.solid(parts('lift-frame', 'lift-frame-sill'), 'mesh', 'hotel lift frame');
    for (const leaf of alcove.leaves) this.physics.movingSolid(leaf, 'box', 'hotel lift door');
  }

  /**
   * The doors that open because you walked up to them — Jim: the hotel
   * entrance *"slides open as you approach"*.
   *
   * Two pairs, and they are the same pair twice: the tower's own front door out
   * in the park, and the lobby's south doorway on the other side of the portal.
   * A child who has just watched a door slide open for her and then walks
   * through a permanent hole in a wall has been told the doors were a trick.
   *
   * **The portal is untouched.** `checkDoorways` still fires on exactly the
   * same patch of ground it always did; these leaves are decoration in front of
   * a trigger that already worked, opening a good two metres before it. That
   * ordering is the whole design — the doors have to be visibly open by the
   * time she reaches the threshold, or she walks through shut ones.
   */
  private fitInnerDoors(): void {
    // The same pair as the tower's own (`Hotel.fitOuterDoors`), on the lobby's
    // side of the portal, in the south wall.
    const inside = createEntranceDoors();
    inside.root.position.set(LOBBY.originX, 0, LOBBY.originZ + LOBBY.halfZ);
    inside.setOpen(0);
    this.roomShell(LOBBY).add(inside.root);
    this.innerDoors = inside;
  }

  /**
   * One frame of every door and dial in the hotel.
   *
   * The lift's doors are driven from `HotelLift.doorOpenness()` rather than
   * from its phase: the lift owns *when*, the alcove owns what that looks like,
   * and a copy of that switch statement over here would go stale the next time
   * a phase is added. Same reason `activeRoom()` exists — while the car is
   * "travelling" the doors that matter are the ones in the room she is about to
   * be standing in, and only the lift knows which that is.
   */
  private updateDoors(dt: number): void {
    // Each alcove's doors are as open as the widest lift at it, and its dial
    // reads that lift's storey: each child has a lift of her own (a portal
    // lift has no car), and with one child this is her lift's, as it was.
    const { stays } = this;
    for (const alcove of this.alcoves) {
      let open = 0;
      let showing: HotelLift = this.lift;
      for (let i = 0; i < stays.length; i += 1) {
        const lift = stays[i]?.lift;
        if (!lift || lift.activeRoom() !== alcove.room) continue;
        const openness = lift.doorOpenness();
        if (i === 0 || openness > open) showing = lift;
        open = Math.max(open, openness);
      }
      alcove.alcove.setOpen(open);
      alcove.alcove.setStorey(showing.indicatedStorey());
    }

    const player = this.player;
    if (!player) return;

    if (this.innerDoors) {
      // Open for either child who is near them, in the lobby.
      const visitors = this.occupancy.all;
      let near = false;
      for (let i = 0; i < visitors.length && !near; i += 1) {
        const visitor = visitors[i]!;
        const localX = visitor.player.position.x - LOBBY.originX;
        const localZ = visitor.player.position.z - LOBBY.originZ;
        near =
          visitor.inside &&
          this.roomOf(visitor.player) === LOBBY &&
          Math.abs(localX) < AUTO_DOOR_SIDE &&
          localZ > LOBBY.halfZ - AUTO_DOOR_REACH;
      }
      this.innerOpen = easeDoor(this.innerOpen, near ? 1 : 0, dt);
      this.innerDoors.setOpen(this.innerOpen);
    }
  }

  /**
   * The imperial composition — Jim's reference photograph, realised: two
   * mirrored curved flights sweep up to a landing at 3.84 m, a single wide
   * straight flight carries on to the gallery at 5.44 m, and the 5.85 m arch
   * **under** the landing is open — the room's axis runs from the entrance,
   * under the arch, through the colonnade beneath the gallery to the north
   * wall. An overhang is nothing special to the physics world: the slab is a
   * solid with an underside. HANDOFF-lobby-art.md says where every number
   * comes from.
   *
   * The pieces, and who holds whom up:
   *
   * - **The curves** are the artist's `createGrandStaircase`, one hand each,
   *   origins at their arcs' centres, no rotation at all. Each is solid as
   *   drawn (#891, {@link solidFlight}): its treads are steps she climbs
   *   (0.32 m risers, inside her step up), its closed strings, rail and
   *   balusters its flanks. The inner side is drawn as a curb, with no rail.
   * - **The landing** is a true overhang: a slab, solid as drawn, whose
   *   balustrades are the artist's railing tiles, each solid as drawn — they
   *   hold a child on the landing and are nowhere near the child walking
   *   under the arch below her.
   * - **The straight flight** stands on the landing, which is carried the
   *   whole `LANDING_BACK` under it — the one thing the artist's handoff says
   *   can be got wrong and not seen. Solid as drawn, like the curves.
   * - **The gallery** is a colonnade: a full-width deck on columns, open
   *   underneath all the way to the north wall so the arch genuinely sees
   *   through. Its front edge carries a railing with a gap where the flight
   *   lands.
   *
   * Every number is proven against the asset's own exports first
   * ({@link assertStairMatches}) — six numbers kept in step by comments was
   * this repo's most reliable bug, and the artist asked for the mechanism by
   * name.
   */
  private buildMezzanine(shell: Group, room: HotelRoom, plan: Mezzanine): void {
    assertStairMatches(room, plan);

    const { minX, maxX, minZ, maxZ, height, landing, straight } = plan;

    // --- the gallery deck ----------------------------------------------------
    // One slab, full width: its top is the deck plane's single owner (probe
    // 10) and its underside is the colonnade's soffit — solid as drawn, so
    // the top she walks on and the box she sees are one thing.
    const deckSlab = solid(
      new Mesh(
        new BoxGeometry(maxX - minX, 0.4, maxZ - minZ),
        interiorMaterial(room.theme.floor),
      ),
    );
    deckSlab.position.set((minX + maxX) / 2, height - 0.2, (minZ + maxZ) / 2);
    // **The mass that can hide a child.** One group for both slabs and every
    // rail and stick of furniture that stands on them, so the whole overhang
    // ghosts as one thing when the camera would otherwise be looking at the
    // top of it with her underneath.
    const overhang = new Group();
    overhang.name = 'hotel:lobby/overhang';
    shell.add(overhang);
    this.lobbyOverhang = overhang;
    overhang.add(deckSlab);
    // The gallery she walks on, and the soffit a child under it meets: the slab.
    this.physics.solid(deckSlab, 'mesh', 'hotel gallery deck');

    // The columns that hold it up — real, solid, and honest about their tops
    // (the soffit): a ground walker goes round one, a deck walker crosses
    // over it. Symmetric pairs, clear of the straight flight's mouth and of
    // the connector's own exit stride (which `NavGrid` routes through).
    for (const columnX of [-8.6, -4.4, 4.4, 8.6]) {
      const column = crystalColumn(height - 0.4, room.theme.trim);
      this.props.place(shell, room, column, {
        x: columnX,
        z: (minZ + maxZ) / 2 + 1.6,
        radius: 0.62,
        // Measured: its capital is a flat hexagon, under the landing's deck.
        ...measureTop(column),
      });
    }

    // --- the landing ---------------------------------------------------------
    // The slab is drawn at its declared thickness — the number that turns
    // `LANDING_HEIGHT` into headroom, held inside the asset's range by
    // `assertStairMatches` — and covers the whole rectangle, which also
    // carries the straight flight standing on it (the artist's "the platform
    // has to be under all of it").
    const landingSlab = solid(
      new Mesh(
        new BoxGeometry(landing.maxX - landing.minX, landing.slab, landing.maxZ - landing.minZ),
        interiorMaterial(room.theme.floor),
      ),
    );
    landingSlab.position.set(
      (landing.minX + landing.maxX) / 2,
      landing.height - landing.slab / 2,
      (landing.minZ + landing.maxZ) / 2,
    );
    overhang.add(landingSlab);
    this.physics.solid(landingSlab, 'mesh', 'hotel landing');

    // --- the two curved flights ---------------------------------------------
    for (const stair of plan.stairs) {
      const handedness = stair.toAngle > stair.fromAngle ? 'right' : 'left';
      const flight = createGrandStaircase(handedness);
      // Sunk {@link STAIR_SINK} so the top tread's surface rides just below
      // the landing plane the slab owns (probe 10's one-owner rule): the
      // slab's top is the floor she steps off the flight onto.
      flight.root.position.set(stair.centreX, STAIR_SINK, stair.centreZ);
      flight.root.rotation.y = -stair.fromAngle;
      shell.add(flight.root);
      this.solidFlight(flight.root, handedness);

      const sweep = flight.sweep;
      const midRadius = (flight.innerRadius + flight.outerRadius) / 2;
      const treadDepth = flight.outerRadius - flight.innerRadius;
      for (let i = 0; i < flight.treads; i += 1) {
        const top = flight.treadTop(i);
        const angle = stair.fromAngle + (sweep * (i + 0.5)) / flight.treads;

        // …and a keep-out over the tread, so no guest is handed a waypoint on
        // the staircase — a waypoint between the flank colliders is one a
        // body can never reach, and it leans there for ever. `check:hotel`
        // caught exactly this on the first run after the original stair.
        this.props.footprint(room, {
          x: stair.centreX - Math.sin(angle) * midRadius,
          z: stair.centreZ + Math.cos(angle) * midRadius,
          radius: treadDepth * 0.62,
          top,
          solid: false,
        });
      }

    }

    // --- the straight flight -------------------------------------------------
    // Origin at the centre of its bottom riser, standing on the landing,
    // climbing toward −Z onto the gallery — the asset's own frame, so no
    // rotation and no half-anything arithmetic.
    const grand = createStraightStaircase();
    grand.root.position.set(straight.centreX, landing.height + STAIR_SINK, straight.frontZ);
    shell.add(grand.root);
    this.solidFlight(grand.root, 'straight');
    // --- the ways between the levels, declared for the router ---------------
    // Three edges — each curve (floor ↔ landing) and the straight flight
    // (landing ↔ gallery) — derived from the same plan as the treads, so a
    // route from the floor to the gallery multi-hops through the landing with
    // no further declaration. ARCHITECTURE-DECISIONS.md Decision 11.
    for (const path of mezzanineWalkConnectors(plan)) {
      this.connectors.add(
        path.map((p) => ({ x: room.originX + p.x, y: p.y, z: room.originZ + p.z })),
      );
    }
  }

  /**
   * **A flight, solid as drawn** (#891): its treads are the stair she climbs
   * — 0.32 m risers, well inside the character's step — and its closed
   * strings, handrail, balusters and newels are its flanks, floor to rail.
   * Each is the asset's own triangles: a curved flight is nothing a box or a
   * hull could follow.
   */
  private solidFlight(root: Object3D, flight: 'left' | 'right' | 'straight'): void {
    const part = (suffix: string): Object3D => {
      const mesh = root.getObjectByName(`stair-${flight}-${suffix}`);
      if (!mesh) throw new Error(`HotelInterior: the ${flight} flight has no '${suffix}'`);
      return mesh;
    };
    this.physics.solid(part('tread'), 'mesh', 'hotel stair');
    this.physics.solid(['stringer', 'rail', 'baluster', 'newel'].map(part), 'mesh', 'hotel stair flank');
  }

  /**
   * The windows in one wall — Jim's *"a room without windows is not
   * inviting"*, and *"the windowless building is weird and claustrophobic"*.
   *
   * **The room declares, this builds** (`layout.ts`'s `WindowWall`). It
   * replaced a single hand-built glowing band bolted to the breakfast room's
   * north wall — a fact about one room, written somewhere no other room could
   * inherit it — with a mechanism every floor gets for four numbers.
   *
   * Two meshes per pane, and both of them earn their place:
   *
   * - a **soft glow** flat against the wall, a little larger all round, in
   *   that floor's own `glow` colour. This is the light *spilling in*, and it
   *   is what stops a bright rectangle reading as a poster. Painted rather
   *   than lit: a real light per pane would be twenty-odd lights for a effect
   *   that never moves (see `hotel/lighting.ts` for what is actually lit).
   * - the **pane** itself, standing proud of it: `glassTint`, self-lit, the
   *   same crystal the floor plate and the tower outside are made of.
   *
   * `spans` is the wall's *solid* stretches, handed in by the caller that just
   * worked them out to leave the doorways alone. Clipping to them here is what
   * makes the declared numbers safe to edit: the doorway is respected by
   * construction rather than by everybody remembering it.
   */
  private glazeWall(
    shell: Group,
    room: HotelRoom,
    side: WallSide,
    spans: readonly (readonly [number, number])[],
  ): void {
    const plan = room.windows[side];
    if (!plan) return;

    const alongX = side === 'north' || side === 'south';
    // Distance from the room's centre to the wall's inner face, and which way
    // "into the room" points on this side.
    const face = (alongX ? room.halfZ : room.halfX) - WALL_HALF_DEPTH;
    const inward = side === 'north' || side === 'west' ? 1 : -1;
    const height = plan.head - plan.sill;
    if (height <= 0) return;
    const centreY = (plan.sill + plan.head) / 2;

    // The face against the wall is never seen, so it is not made: a box's faces are +x, -x, +y, -y, +z, -z, six indices each.
    const back = (alongX ? 4 : 0) + (inward > 0 ? 1 : 0);
    const backless = (box: BoxGeometry): BoxGeometry => {
      box.setIndex([...box.getIndex()!.array].filter((_, i) => Math.floor(i / 6) !== back));
      box.clearGroups();
      return box;
    };
    const glassMaterial = toonMaterial(PALETTE.glassTint, { emissive: PALETTE.glassTint, emissiveIntensity: 0.92 });
    const glowMaterial = toonMaterial(PALETTE.blossomWhite, { emissive: room.theme.glow, emissiveIntensity: 0.42 });

    for (const glazed of glazedSpans(room, side)) {
      for (const [from, to] of spans) {
        const a = Math.max(glazed.from, from);
        const b = Math.min(glazed.to, to);
        if (b - a < MIN_PANE_WIDTH) continue;
        const width = b - a;
        const along = (a + b) / 2;

        const glow = decal(
          new Mesh(
            backless(alongX
              ? new BoxGeometry(width + GLOW_MARGIN * 2, height + GLOW_MARGIN * 2, 0.06)
              : new BoxGeometry(0.06, height + GLOW_MARGIN * 2, width + GLOW_MARGIN * 2)),
            glowMaterial,
          ),
        );
        const pane = decal(
          new Mesh(
            backless(alongX
              ? new BoxGeometry(width, height, 0.14)
              : new BoxGeometry(0.14, height, width)),
            glassMaterial,
          ),
        );
        glow.name = 'hotel.window-glow';
        pane.name = 'hotel.window';
        if (alongX) {
          glow.position.set(along, centreY, -inward * face + inward * 0.04);
          pane.position.set(along, centreY, -inward * face + inward * 0.1);
        } else {
          glow.position.set(-inward * face + inward * 0.04, centreY, along);
          pane.position.set(-inward * face + inward * 0.1, centreY, along);
        }
        shell.add(glow, pane);
      }
    }
  }

  private dressLobby(): RipikaStatueHandle {
    const shell = this.roomShell(LOBBY);

    // The mosaic floor — Jim's first note after playing it, and the single
    // biggest reason the lobby stops reading as a big pink rectangle. See
    // `core/textures.ts`'s `mosaicTexture` for why a tiling map is the right
    // answer here and a material colour is not.
    this.layMosaic(shell, LOBBY);

    // The giant RiPika on its floor medallion — Eleri: "a disco ball above
    // the ripika statue," originally, which is where it hung until issue
    // #305 (19 Aug 2026): Jim, playing — "the disco ball in the hotel lobby
    // overlaps the statue's head." It had shared this axis with her since 7
    // August, and going 3x size that same day is what turned "above her"
    // into "through her." His ruling moved the ball off this axis entirely,
    // to `DISCO_Z` near the chandelier below — see `hangDiscoBall`'s call
    // site there for where and why. The statue keeps this spot, **on the
    // axis, south of the arch**: doors → runner → the statue's medallion →
    // under the arch → the colonnade. A grand lobby's centrepiece stands on
    // the promenade and you walk round it, which the rainbow ring invites;
    // it must not stand IN the archway, which the old spot (0, −1) now is.
    //
    // **z moved with the whole foyer** when it grew by `LOBBY_FOYER_GROWTH`
    // (17 Aug 2026, issue #271's paintings coming back) — the statue's own
    // position relative to the door, the runner and the seating either side
    // of it is exactly what it always was, just carried 5 m further from
    // the (unmoved) lift and stairs hall. See that constant's doc in
    // `layout.ts`.
    const STATUE_Z = 4.6 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT;
    const statue = createRipikaStatue();
    // Solid at its plinth's own 1.15 m footing — Jim: *"the statues and chairs
    // you can clip through are weird."*
    this.props.place(shell, LOBBY, statue.root, {
      x: 0,
      z: STATUE_Z,
      radius: 1.2,
      // The statue's real height — far above any jump, so no plate; honest
      // rather than Infinity so probe 11's pillar sweep stays meaningful.
      top: statue.height,
    });
    // The medallion: Eleri's rainbow ring, inlaid round the plinth. Inner
    // radius 1.4 clears the 1.15 m footing; six 0.15 m bands (0.22 until
    // issue #270's foyer/hall partition landed at `LOBBY_HALL_Z`) keep the
    // whole medallion inside the runner's line **and** short of the new
    // partition — `check:hotel` probe 19 measures the built ring's box
    // against the built wall's, so the two cannot drift back into each other.
    const ring = rainbowRing(1.4, 0.15);
    ring.position.set(0, 0, STATUE_Z);
    shell.add(ring);
    // Kept, because checking in flashes them — see `checkIn`. The ring is six
    // meshes with six materials and this is the only handle on them; asking
    // the scene graph for "the rainbow" every frame would be a string lookup
    // in the render loop for something that never moves.
    for (const band of ring.children) {
      if (band instanceof Mesh && band.material instanceof MeshToonMaterial) {
        // Armed but off: `emissiveIntensity` defaults to 1, so setting the
        // emissive colour without also zeroing the intensity would leave the
        // rainbow permanently self-lit — the flash would be the *normal* state
        // and checking in would make it stop.
        band.material.emissive.setHex(band.material.color.getHex());
        band.material.emissiveIntensity = 0;
        this.cheerLights.push(band.material);
      }
    }

    // **The chandelier** — the artist's pendant cluster, hung on the axis
    // over the arch's mouth, high in the double-height space: the lowest
    // globe stays above the gallery's own deck, and a hatted child on the
    // landing walks nowhere near it. Its glow is a real light, built by
    // `hotel/lighting.ts`'s own helper so the fitting and the room's lamps
    // stay one system. z carries `LOBBY_FOYER_GROWTH` with the rest of the
    // hall it hangs over — the arch itself moved.
    const CHANDELIER_Z = -0.7 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT;
    const chandelier = createChandelier();
    chandelier.root.position.set(0, 8.7, CHANDELIER_Z);
    shell.add(chandelier.root);
    const pendant = pendantLight();
    pendant.position.set(0, 8.7 - chandelier.height / 2, CHANDELIER_Z);
    shell.add(pendant);

    // **The disco ball** — moved here 19 Aug 2026, issue #305. Jim's ruling:
    // "move the disco ball to between the bifurcated staircase." x = 0 is
    // already equidistant between the two mirrored flights (they're built at
    // `±STAIR_ARC_C`, same z). `DISCO_Z` is picked from the **built park's
    // own meshes**, not the arc maths that placed them — a headless survey
    // of `hotel.hotelRoot` (`check:hotel` probe 28 below re-runs the same
    // measurement on every build) found:
    //   - the overhang — the landing, the gallery deck, and every sofa,
    //     planter and column standing on either — has a real box reaching no
    //     further south than z ≈ −15.4, so any z south of that clears the
    //     low 3.44 m archway underneath it and its furniture entirely;
    //   - both curved flights' real boxes stop at |x| ≈ 2.9 nearest this
    //     axis and top out at y ≈ 4.97 (the top newels' finials) — x = 0 is
    //     clear of stair mass at any z on this axis, and the ball hangs 3+ m
    //     above their tallest point regardless, so the beam's 9.6 m span
    //     crossing their footprint in plan (it has to, at this scale) never
    //     becomes a real 3-D collision;
    //   - the chandelier already hangs on this same axis at `CHANDELIER_Z`,
    //     real box reaching to z ≈ −12.6 on its south face — the ball's own
    //     radius at this scale is ≈1.4 m, so keeping `DISCO_Z` this far
    //     south of it leaves the two a real 0.4 m apart, not just centre to
    //     centre.
    // Same height and scale as before (8.3 m, 3x) — nothing about *why*
    // those changes, only where.
    //
    // Issue #307: the beam must reach the room's *real* walls at this z —
    // full room width (wall centreline to wall centreline, so each end
    // embeds into the wall rather than stopping short of it), not a length
    // guessed from the ball's own scale. The ball sits on the promenade axis
    // (x = 0), which is also the room's own centre, so a beam spanning the
    // full width is centred on the ball for free — still true after the ball
    // moved from `STATUE_Z` to `DISCO_Z`, since `LOBBY` is one rectangular
    // shell for its whole depth.
    const DISCO_Z = CHANDELIER_Z + 2.9;
    this.hangDiscoBall(shell, 0, 8.3, DISCO_Z, {
      scale: 3,
      lit: true,
      room: LOBBY,
      beamSpan: LOBBY.halfX * 2,
    });

    // The desk is 2.67 m of bowed crystal counter — a run, so a rectangle
    // rather than a disc, or a child could not walk along it to reach the far
    // end of it.
    //
    // **Dead centre of its own reception room, facing the doors** — see
    // RECEPTION_X's header (issue #280): the room between
    // {@link LOBBY_HALFZ_BEFORE_RECEPTION} (the doorway into the rest of the
    // lobby) and the front door holds nothing else, so the desk is the one
    // and only thing a child sees stepping in.
    const desk = createReceptionDesk();
    this.receptionDesk = desk.root;
    this.props.place(shell, LOBBY, desk.root, {
      x: RECEPTION_X,
      z: RECEPTION_Z,
      halfX: 1.35,
      halfZ: DESK_HALF_Z,
      // The asset's own measured height (counter plus key board). No plate:
      // the counter is not the top of the asset, so there is no honest floor.
      top: desk.height,
    });
    const reception = createKeeper({ look: KEEPER_LOOKS.reception, speaks: true });
    // The receptionist is a person, and people in this park are scenery-soft
    // (see `NpcSystem.separate` for the one exception, which is a push rather
    // than a wall). She stands behind her own solid desk regardless.
    this.props.place(shell, LOBBY, reception.root, {
      x: RECEPTION_X,
      z: RECEPTIONIST_Z,
      radius: 0.7,
      top: reception.height,
      solid: false,
    });
    // On a step: their hands clear of the counter, their hair of the keys.
    reception.root.scale.setScalar(0.9);
    reception.root.position.y += 0.2;
    reception.root.position.z += 0.15;
    this.keepers.push(reception);
    this.keeperFaces.push(new KeeperFace({ ...reception, front: RECEPTION_Z + DESK_HALF_Z - reception.root.position.z, counter: 3, saying: () => this.speech?.lines[this.speech.index] ?? null }));
    this.receptionist = reception;
    // Her speech bubble hangs over her own head and moves with nothing, because
    // she never moves. Parented to the lobby's shell so it vanishes with the
    // hotel; positioned once, here, rather than every frame.
    this.receptionBubble.anchorAt(RECEPTION_X, reception.height + 0.42, RECEPTIONIST_Z);
    shell.add(this.receptionBubble.sprite);

    // **The axis.** A runner in two lengths — doors to the medallion, then
    // medallion to the arch's mouth — so the promenade reads as one line from
    // the entrance, round the statue, under the arch and into the colonnade.
    // Two pieces rather than one because a decal under the medallion's own
    // bands would sit inside the depth ladder's two-step window (probe 17).
    //
    // The south piece moves with `LOBBY_FOYER_GROWTH` (+) — it runs
    // doors-to-medallion, and both of those moved with the statue. The north
    // piece runs medallion-to-arch, and the arch moved too, the other way
    // (−) — so this one carries the *same constant, negated*: the medallion
    // ends up twice as far from the door as it was, and each runner still
    // reaches exactly what it always reached.
    const runnerSouth = rug(3.2, 4.6, LOBBY.theme.accent, PALETTE.blossomWhite);
    runnerSouth.position.set(0, 0, 9.8 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT);
    shell.add(runnerSouth);
    const runnerNorth = rug(3.2, 3.9, LOBBY.theme.accent, PALETTE.blossomWhite);
    runnerNorth.position.set(0, 0, -0.35 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT);
    shell.add(runnerNorth);

    // The breakfast corner — "breakfast ... at the ground floor". Two tables
    // only (the *room* full of them is Floor 1 now), tucked in the south-west
    // corner by the west windows, where a café by the glass belongs — not
    // scattered mid-floor where they read as lost furniture — but table A a
    // clear strip of floor out from the wall, never a pocket: see
    // {@link CAFE_TABLE_A}.
    this.placeBreakfastTable(shell, LOBBY, CAFE_TABLE_A.x, CAFE_TABLE_A.z, 'lobby-a', CAFE_TABLE_A.spin);
    // Spun so its chairs sit east-west (at the first spin a chair interleaved
    // with the west lounge's rug). "kept clear of the west wall's painting"
    // no longer describes this table specifically — the paintings that
    // spacing was measured against are the two returning ones below, hung
    // well north of here in the gap `LOBBY_FOYER_GROWTH` opened, not beside
    // the café — but the same two-metre clearance this spin bought is still
    // worth keeping for whatever else ends up on that wall.
    this.placeBreakfastTable(shell, LOBBY, CAFE_TABLE_B.x, CAFE_TABLE_B.z, 'lobby-b', CAFE_TABLE_B.spin);

    // **Two mirrored seating groups flanking the axis** — the symmetric pair
    // every grand lobby seats its guests in, shifted a stride south of the
    // old spots so the rugs stay clear of the flights' feet. Both groups face
    // +Z so you see who is sitting on them (the camera rule). z carries
    // `LOBBY_FOYER_GROWTH` with the rest of the foyer.
    for (const side of [-1, 1] as const) {
      const lounge = roundRug(2.6, LOBBY.theme.accent, PALETTE.stonePinkLight);
      lounge.position.set(side * 7.6, 0, 5.3 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT);
      shell.add(lounge);
      for (const [x, colour] of [
        [side * 5.9, PALETTE.markerSky],
        [side * 9.2, PALETTE.markerMint],
      ] as const) {
        // The drawn sofa's own footprint, solid to the seat (`sofaPlan`).
        this.props.place(shell, LOBBY, sofa(2.6, colour, PALETTE.blossomWhite), {
          x,
          z: 4.8 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
          ...sofaPlan(2.6),
        });
      }
      const table = bedsideTable();
      this.props.place(shell, LOBBY, table.model, {
        x: side * 7.6,
        z: 6.4 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
        radius: BEDSIDE_TABLE_RADIUS,
        ...measureTop(table.model),
        drawn: table.solids,
        what: BEDSIDE_KIND,
      });
    }

    // Crystal columns — the lobby's theme is "a grand crystal welcome", and a
    // column is the only prop in the hotel taller than a grown-up. The two on
    // the west wall now rise 8.3 m, because the room grew to 8.9 with the
    // composition and a 5.8 m column under an 8.9 m wall reads as a stub.
    //
    // Both stand against the **west** wall, and that is not decoration: the
    // camera looks along (−X, −Z) and down 38°, so anything tall on the +X or
    // +Z side of a child stands between her and the lens. The far two walls
    // are the only place a tall prop is free. (Same rule as
    // `nearWallsHidden`, applied to furniture rather than a wall.) They are
    // set between the west windows rather
    // than across them. The old cluster at (12, −10.4) stood where the
    // colonnade now runs; it holds the east bay's corner instead, mirroring
    // the west one.
    //
    // **Every one of these carries `LOBBY_FOYER_GROWTH`, sign matching
    // which side of the partition it is on.** The south column and the two
    // south planters (+) are the entire point of the growth — issue #271's
    // returning paintings hang in the gap this opens between the relocated
    // column and the lift's own exclusion line (that constant's own doc).
    // The hall-side column, both clusters and the hall planter (−) are not
    // about the paintings at all; they carry it only because the hall they
    // stand in moved with the wall it is built flush against.
    this.placeProps(shell, LOBBY, [
      {
        prop: () => crystalColumn(8.3, LOBBY.theme.floor),
        x: -11.9,
        z: -6.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
        radius: 0.62,
      },
      {
        prop: () => crystalColumn(8.3, LOBBY.theme.floor),
        x: -11.9,
        z: 6.6 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
        radius: 0.62,
      },
      { prop: () => crystalCluster(0x10b1), x: -12.2, z: -5.8 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT },
      { prop: () => crystalCluster(0x10b2), x: 12.2, z: -5.8 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT },
      // Back at its natural, mirrored x (3.4, matching the planter at −3.4),
      // 18 August 2026: it moved to 7.2 only to dodge the reception check-in
      // stand spot, which shared this room with it at the time. Issue #280's
      // room split moved the desk (and its stand spot) into its own room
      // entirely — see {@link RECEPTION_X} — so nothing here needs dodging
      // any more.
      { prop: () => crystalPlanter(0x10b3), x: 3.4, z: 10.8 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT },
      { prop: () => crystalPlanter(0x10b5), x: -3.4, z: 10.8 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT },
      { prop: () => crystalPlanter(0x10b4), x: -6.2, z: -6.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT },
    ]);

    // The one keep-out in the lobby that is not a prop: the patch of floor a
    // child stands on to check in — now in the reception room, a few strides
    // south of the desk (toward the front door), same convention as before
    // the room split. See `HotelProps.reserve`.
    this.props.reserve(LOBBY, RECEPTION_X, RECEPTION_Z + 2.2, 2);
    this.hangOnWalls(shell, LOBBY, {
      // Ground-level sconces on the north wall light the colonnade — the
      // north wall is the end of the axis now, the far side of the
      // see-through, and a dark terminus reads as a hole rather than a room.
      north: [-8.4, 0, 8.4],
      // The southern sconce moved off z = -6 when the west wall's northern
      // pane did (see `LOBBY.windows` — a sconce on glass lights nothing).
      // Both are hall fixtures (they light the stairs-and-lifts hall, not
      // the foyer) and carry `− LOBBY_FOYER_GROWTH` with the rest of it.
      west: [-4.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT, 2 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT],
      // **Issue #271, then #271-again: the paintings are back, on the west
      // wall, south of the lift.**
      //
      // The north wall is still permanently out — every point on it stands
      // under the gallery deck (`LOBBY.mezzanine` reaches the whole width of
      // that wall), so the fixed camera's own ray from anywhere on it
      // crosses the deck's box before it reaches the lens;
      // `mezzanineHidesPoint` says so, which is how the original bug was
      // found. {@link clearOfGlass} refuses a spot the deck hides (the same
      // way it already refuses one over glass), so that wall can never host
      // one again, whatever this array says.
      //
      // The west wall was the fix, once there was somewhere on it — the
      // first attempt found there wasn't: every point on it sits within
      // 0.31 m (local x) of the lift's own boarding band, whose 2.6 m
      // half-width plus a picture's 2 m pick radius plus the tap-spacing
      // finger needs 5.73 m of clearance from `liftZ` (the exact number
      // moves with the lift, since `LOBBY_FOYER_GROWTH` shifts that too),
      // and both directions from there were already spoken for by the
      // crystal column and the café. Jim's call (17 Aug 2026): don't drop
      // the paintings, make more wall — {@link LOBBY_FOYER_GROWTH} moves
      // every foyer fixture's own local z by itself, which (added to the
      // same shift in the room's own origin) doubles to how far each
      // actually ends up from the lift. The seating group's sofas turned out
      // to be the binding one, not the column — `check:hotel`'s "Look!"
      // stand-spot probe (7) found a picture's stand point still landing on
      // a sofa at the growth's first, smaller value, which the column alone
      // would never have caught — so these two hang in the stretch between
      // the lift's own exclusion line and the sofas' own (now much further)
      // north edge, `clearOfGlass`'s own search finding the exact clear
      // metres within it rather than this array guessing them.
      pictures: [
        { wall: 'west', along: 7.0 - RECEPTION_ORIGIN_SHIFT, width: 1.5, height: 1.25, seed: 0x10c2 },
        { wall: 'west', along: 9.4 - RECEPTION_ORIGIN_SHIFT, width: 1.5, height: 1.25, seed: 0x10c3 },
      ],
    });
    this.dressMezzanine(shell);

    // A painted arrow on the floor pointing at the lift — "an arrow showing
    // the way to your floor, on the floors of the hotel". Two legs now
    // (issue #270): the straight line this used to be would have crossed the
    // new foyer/hall partition through solid wall — its two endpoints sit on
    // the same (negative) side of x, so a single straight line between them
    // never reaches {@link LOBBY_HALL_DOOR_X}'s doorway however that constant
    // is tuned. The first leg carries on past the statue to the doorway; the
    // second picks up on the far side and carries on between the west
    // seating group and the café to the lift's mouth. Every z here carries
    // `LOBBY_FOYER_GROWTH`, sign matching whichever side of the (also-moved)
    // doorway it is on: + for the first leg's start (it is routed round the
    // statue, a foyer fixture), − for both the doorway crossing itself and
    // the second leg's end at the lift's own (also relocated) mouth.
    //
    // **A decal tier up from the default**, because the first leg's straight
    // line still passes inside the rainbow ring's own radius round the
    // statue — `check:hotel` probe 17 caught the two exactly coplanar at
    // 4·`DECAL_STEP` (both 0.080 m, "0.0 mm apart"), the same class of
    // flicker the garden's arrow already sidesteps over its own stacked lawn
    // rug.
    this.paintArrow(
      shell,
      -2.4,
      9.2 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      0,
      2.4 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      8 * DECAL_STEP,
    );
    this.paintArrow(
      shell,
      0,
      1.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      -10.8,
      0.4 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      8 * DECAL_STEP,
    );

    // The bathroom (issue #272, own-room rewrite issue #281) — south-east
    // corner of the *foyer*, now a genuinely enclosed room: `LOBBY.partitions`
    // closes the two sides the room's own east wall (x = 13, untouched by
    // #280) and the reception/lobby partition (its new south side — see
    // `LOBBY.partitions`'s own comment for why that's the wall now) don't
    // already own, door on the (widened-in) west wall at x = 7.0. Clear of
    // the breakfast corner (south-west, x ≈ −10), the seating groups and
    // columns (|x| ≤ 12.2, z ≤ 7.6) and the corner planters (x = ±3.4,
    // z = 11.8) — all of it, this bathroom included, carrying #280's
    // `+ LOBBY_FOYER_GROWTH − RECEPTION_ORIGIN_SHIFT` foyer shift together, so
    // the relative gaps between them are exactly what they always were.
    //
    // With the door pushed well west, the pan sits with room to spare from
    // both the doorway's own clearance zone (reach 1.24 m from x = 7.0) and
    // its tap-spacing band (a further finger, `check:tap-spacing`), and
    // still a comfortable margin short of the east wall — no more fighting
    // one rule against the other the way the narrower nook did.
    //
    // A tighter pick radius than the suite's own 1.8 m default — this small
    // a room puts the "Use" zone within a finger of its own doorway
    // (`check:tap-spacing`'s rule) at the default radius.
    const rect = clearFloorAround(LOBBY, 11.5, 10.7 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT);
    this.buildBathroomFixtures(
      shell,
      LOBBY,
      rect,
      11.5,
      10.7 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      10.2,
      10.7 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      10.8,
      9.8 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      -Math.PI / 2,
      0.9,
    );

    return statue;
  }

  /**
   * Breakfast, **Floor 1** — the big room.
   *
   * Jim, having played it: *"Breakfast should be on the 1st floor … and should
   * be a large room with lots of tables and a buffet with breakfast foods."*
   * So: seven tables, none of them square-on to another, and a twelve-metre
   * buffet along the far wall with a keeper serving behind it.
   *
   * **The tables are laid out by hand, not scattered.** `dressDeck`'s seeded
   * rejection sampler is right for the castle, whose plan moves under it; this
   * room's plan is these fourteen numbers, and a hand layout is the one that
   * can guarantee a clear lane from the lift alcove to the buffet — which is
   * the walk a child actually makes here.
   */
  private dressBreakfast(): void {
    const shell = this.roomShell(BREAKFAST);

    // Seven tables. Each gets its own `spin`, so the room reads as a café that
    // people have been sitting in rather than as a grid — the chairs, the
    // bowls and the sit-down pose all rotate with it, so the mechanics do not
    // notice.
    // Tables a and e moved east/south on 8 Aug 2026: each had a chair whose
    // "Sit" zone reached inside a finger of the lift's boarding band, so a
    // tap aimed at the lift sat a child down instead (the tap-spacing rule,
    // `world/tapSpacing.ts` — `check:tap-spacing` measures every chair).
    const tables: readonly (readonly [number, number, string, number])[] = [
      [-6.4, 6.2, 'b1-a', 0.34],
      [-2.4, 6.4, 'b1-b', -0.52],
      [3.4, 5.6, 'b1-c', 0.18],
      [8.8, 4.6, 'b1-d', -0.3],
      [-4.6, 0.2, 'b1-e', 0.62],
      [-2.6, -3, 'b1-f', -0.16],
      [7.4, -0.8, 'b1-g', 0.46],
    ];
    for (const [x, z, id, spin] of tables) {
      this.placeBreakfastTable(shell, BREAKFAST, x, z, id, spin);
    }

    // The buffet, along the north wall — the wall the camera looks straight
    // at (see `hotel/dressing.ts`'s header on which walls are visible), so the
    // food is the thing you see when you walk in.
    // Fourteen metres of counter, registered as fourteen metres of counter:
    // one footprint, which makes it solid *and* which `place.ts` covers with a
    // chain of keep-out discs so a guest can still stroll along it.
    this.props.place(shell, BREAKFAST, buffetCounter(14), {
      x: 1.5,
      z: BUFFET_Z,
      halfX: 7.12,
      halfZ: BUFFET_HALF_Z,
      // The counter top — a jump can just reach it, so a determined child can
      // stand on the buffet, which is exactly the sort of thing she should be
      // able to do to a buffet.
      top: BUFFET_TOP,
    });
    this.layBuffet(shell, 1.5, BUFFET_Z, 14);

    const server = createKeeper({ look: KEEPER_LOOKS.breakfast });
    this.props.place(shell, BREAKFAST, server.root, {
      x: 1.5,
      z: -8.25,
      radius: 0.7,
      top: server.height,
      solid: false,
    });
    server.root.position.y += 0.08;
    server.root.position.z -= 0.05;
    this.keepers.push(server);
    this.keeperFaces.push(new KeeperFace({ ...server, front: BUFFET_Z + BUFFET_HALF_Z - server.root.position.z, turn: [-0.7, 0.7] }));

    // (Floor 1's windows are `BREAKFAST.windows` now — seven declared panes
    // along this same north wall, built by `glazeWall`. The single hand-built
    // glowing band that used to be nailed here is gone: it was a fact about
    // one room, kept somewhere no other room could inherit it.)

    // The runner from the lift into the room, and the corners.
    const runner = rug(5, 3, BREAKFAST.theme.trim, PALETTE.blossomWhite);
    runner.position.set(-9.2, 0, 0);
    shell.add(runner);

    // The sun on the floor — Floor 1's theme in one shape, in the middle of
    // the room, which is the first thing the lift doors show you.
    const sun = sunburst(3.2);
    sun.position.set(1, 0, 1.6);
    shell.add(sun);

    this.placeProps(shell, BREAKFAST, [
      { prop: () => crystalCluster(0x20b1), x: -10.6, z: -7.4 },
      { prop: () => crystalCluster(0x20b2), x: 11, z: -7.4 },
      { prop: () => crystalPlanter(0x20b3), x: -10.8, z: 6.4 },
      { prop: () => crystalPlanter(0x20b4), x: 10.6, z: 1 },
    ]);
    this.hangOnWalls(shell, BREAKFAST, {
      // No sconces on the north wall here: the glowing window band already
      // lights it, and anything mounted lower would be behind the buffet.
      north: [],
      west: [-7, 7],
      // One painting here now, south of the lift on the west wall's only
      // stretch a finger clear of the boarding band (tap-spacing rule,
      // 8 Aug 2026) — its old twin at z 5 sat 0.40 m from the band, and the
      // matching compliant stretch north of the lift belongs to the wall's
      // own "Look out" pane at 8.1.
      pictures: [{ wall: 'west', along: -6.4, width: 1.6, height: 1.2, seed: 0x20c1 }],
    });

    // The bathroom (issue #272, own-room rewrite issue #281) — south-east
    // corner, same shape as the lobby's: `BREAKFAST.partitions` closes the
    // two open sides, door on the west wall, jamb at the (grown) south wall.
    // The floor grew deeper (`BREAKFAST.halfZ`) so the door sits a full
    // 5.5 m south of table b1-d (8.8, 4.6) — clear of it and its chairs'
    // "Sit" zones for both `check:hotel`'s doorway-clearance check and
    // `check:tap-spacing`'s finger rule. The pan sits east and well south of
    // the door's own tap-spacing band — the extra room's own depth is what
    // buys the "Use" zone its clearance, not extra width (see `halfX`'s own
    // comment for why widening the room instead put a painting in a wall).
    // It also sits a body's width shy of the east wall, not flush against it
    // — `check:hotel` found the wall's own face shoving a standing child
    // sideways at the position tried first.
    //
    // The whole nook — this query point and every coordinate below — is
    // translated a further 0.6 m south of that (`BREAKFAST.halfZ`'s own
    // comment): the room's own NW corner sat only 0.226 m from b1-d's own
    // chair (a real 0.324 m disc-into-wall overlap — PR #281 review, 18 Aug
    // 2026), and a pure translation keeps every fixture's spacing from every
    // other fixture exactly as it was, so nothing here needed re-deriving.
    const rect = clearFloorAround(BREAKFAST, 10.9, 9.1);
    // A tighter pick radius than the suite's own 1.8 m — this nook has a
    // breakfast chair for a neighbour, and check:tap-spacing wants a full
    // finger (TAP_FINGER_METRES) between them.
    this.buildBathroomFixtures(shell, BREAKFAST, rect, 10.9, 7.6, 9.6, 7.6, 11.0, 9.6, Math.PI / 2, 0.9);
  }

  /**
   * Floor 50 — **up among the clouds**, which is the only thing about a
   * fiftieth floor a six-year-old cares about.
   *
   * The theme does the heavy lifting (sky-blue walls over a deeper sky floor,
   * `layout.ts`'s `CORRIDOR_THEME`); this adds the two shapes that say *sky*
   * without a word: chunky flat stars on the far wall, at the same angle as
   * the "yours" door's own star, and clouds floating **above the wall line**,
   * which an open-topped room is uniquely able to show off.
   */
  private dressCorridor(): void {
    const shell = this.roomShell(CORRIDOR);
    const sky: readonly number[] = [
      PALETTE.markerSky,
      PALETTE.flowerBlue,
      PALETTE.bubbleSkin,
      PALETTE.buildingRoof,
    ];

    // Life-sized statues of all the cute pets, on little plinths, each one
    // solid as drawn: see {@link petStatue}, the one owner of what a statue is
    // and the solids it is.
    /**
     * **The row's spacing is derived, not typed: from her.**
     *
     * It was `-7.5 + index * 5`, which is centred for exactly four pets and
     * silently walks off the end for five: RiPika joining `PET_KINDS` put a
     * plinth at x = 12.5 in a corridor whose wall is at 11. Then it was fitted
     * to a ±7.5 m span, which at six pets left 1.10 m between plinths — under
     * her width, and a hop at the gap stranded her (see {@link STATUE_GAP}).
     *
     * So the pitch is two plinths and one {@link STATUE_GAP}, 3.3 m, and the
     * row is centred: ±8.25 m for six pets. What bounds it is not the wall but
     * the **doorway clearance zones** at the corridor's ends, which reach much
     * further in than the masonry does — outermost statues at ±9.45 m once
     * made `check:hotel` refuse with *"2 prop(s) block a doorway's clearance
     * zone"*. That check is the guard: a pet more in {@link STATUE_KINDS}
     * lengthens the row, and it says so if the ends reach a doorway.
     */
    const step = 2 * STATUE_PLINTH_RADIUS + STATUE_GAP;
    STATUE_KINDS.forEach((kind, index) => {
      const statue = petStatue(kind);
      const x = (index - (STATUE_KINDS.length - 1) / 2) * step;
      const z = -CORRIDOR.halfZ + 1.4;
      // The footprint is what guests and doorways keep clear of; the parts are
      // what she bumps.
      this.props.place(shell, CORRIDOR, statue.model, { x, z, radius: statue.footprint, top: statue.top, parts: statue.parts, solidAs: statue.solidAs });
    });

    // The runner from the lift to the door. It is also the plainest possible
    // "this way" — the chevrons painted on top of it point along it.
    const runner = rug(17, 2.6, CORRIDOR.theme.accent, PALETTE.blossomWhite);
    runner.position.set(0, 0, 0.6);
    shell.add(runner);

    // Stars on the far wall, at child's-eye height and above.
    const starRng = new Rng(0x30a5);
    for (const [x, y, r] of [
      [-9.6, 2.35, 0.34],
      [-5, 2.62, 0.42],
      [0, 2.3, 0.3],
      [5, 2.66, 0.4],
      [9.6, 2.4, 0.36],
    ] as const) {
      const star = flatStar(r, CORRIDOR.theme.glow);
      star.position.set(x, y, -CORRIDOR.halfZ + 0.3);
      star.rotation.z = starRng.range(-0.3, 0.3);
      shell.add(star);
    }

    // Clouds, floating over the wall line where the iso camera can see them.
    for (const [x, y, z, scale, seed] of [
      [-6.4, 3.7, -1, 1.25, 0x30c1],
      [0.8, 4.05, 1.6, 1, 0x30c2],
      [6.8, 3.65, -0.4, 1.15, 0x30c3],
    ] as const) {
      const puff = cloud(seed, scale);
      puff.position.set(x, y, z);
      shell.add(puff);
    }

    this.placeProps(shell, CORRIDOR, [
      // z = 3.0, not the lift gap's own 2.6: `doorwayClearanceZones` reaching
      // `DOORWAY_THROUGH_DEPTH` further into the room (18 Aug 2026, the
      // `/hotel-suite` furniture fix) caught this cluster 0.22 m inside the
      // west lift doorway's now-deeper zone. It is still the same corner
      // scatter, just a stride further from the door it stands beside.
      { prop: () => crystalCluster(0x30b1, 1, sky), x: -9.8, z: 3.0 },
      { prop: () => crystalCluster(0x30b2, 1, sky), x: 9.6, z: 2.6 },
      { prop: () => crystalPlanter(0x30b3, CORRIDOR.theme.trim, sky), x: -4, z: 2.9 },
      { prop: () => crystalPlanter(0x30b4, CORRIDOR.theme.trim, sky), x: 4, z: 2.9 },
    ]);
    this.hangOnWalls(shell, CORRIDOR, { north: [], west: [-2.9, 2.9], pictures: [] });

    // The door that says "yours", at the corridor's end, with an arrow to it.
    const door = createYoursDoor();
    door.root.position.set(CORRIDOR.halfX - 0.3, 0, 0);
    door.root.rotation.y = -Math.PI / 2;
    paintYours(door.plaque);
    shell.add(door.root);
    if (!saveFlags.hasHotelKey()) this.suiteLockSolid = this.physics.solid(door.root, 'box', 'suite door (locked)');
    this.yoursStar = door.star;
    this.yoursDoor = door.root;
    // A returning child's star is already lit — the door has been hers since
    // the moment reception handed the key over.
    this.lightYoursStar(saveFlags.hasHotelKey());
    this.paintArrow(shell, -2, 0, CORRIDOR.halfX - 2, 0);

    // **No bathroom nook of its own** (issue #272) — this is the one floor of
    // the five where that is the right call rather than a shortfall. The
    // corridor is 8 m deep and every stretch of its east wall that is not
    // the doorway itself is already claimed: the pet statues' row to the
    // north (last one at 7.5, radius 0.95), the crystal cluster to the south
    // (9.6, 2.6) whose own `PLAYER_RADIUS` clearance overruns the real south
    // wall's, and — the one that actually broke `check:hotel` first —
    // `Hotel.marchAtSuiteDoor`'s straight probe down the local z = 0 spine
    // from x = 8 to the "yours" door, which a nook anywhere near the middle
    // of this wall sits squarely on top of. There is no rectangle left big
    // enough for a solid, standable pan and basin a `PLAYER_RADIUS`
    // (0.62 m) apart from each other and from every wall.
    //
    // The suite is not a different floor pretending to be this one: the
    // lift panel answers to this room and the suite both under the single
    // "Yours! · Floor 50" button (`HOTEL_FLOORS`), and its own door is at
    // the far end of this very corridor. Its bathroom (`dressBathroom`,
    // reached through it) is what this floor offers — `check:hotel`'s probe
    // 21 checks exactly that pairing rather than asking this room for a
    // second one it has no honest room to build.
  }

  /**
   * **Floor 12 — the garden floor.** An indoor meadow, twelve storeys up.
   *
   * Jim, 7 August 2026: *"you should be able to go to certain other floors with
   * their own schemes."* The scheme is `GARDEN_THEME`, and the job here is to
   * make the *shape* of the room agree with it: you step out of the lift onto a
   * lawn, walk under a rose arch, and there is a pond with lilies on it.
   *
   * The lawn is the one piece of this worth explaining. It runs the length of
   * the room down the middle, and everything else — hedges, planters, arches —
   * is placed *beside* it, which is what keeps a clear walk from the lift to
   * the far end. Same reasoning as the breakfast room's hand layout: a room a
   * child crosses wants a lane, and a scatter cannot promise one.
   */
  private dressGarden(): void {
    const room = GARDEN_FLOOR;
    const shell = this.roomShell(room);

    // The lawn, straight down the middle — the lane from the lift.
    // The lawn lies over the sand path where they cross, so it rides one rug
    // tier up — two rugs on the same rungs are exactly the coplanar flicker
    // probe 17 measures.
    const lawn = roundRug(3.4, PALETTE.grass, PALETTE.grassLight, 1);
    lawn.position.set(1.5, 0, 1.2);
    shell.add(lawn);
    const path = rug(17, 2.4, PALETTE.pathSand, PALETTE.pathEdge);
    path.position.set(-0.5, 0, -2.6);
    shell.add(path);

    // Two rose arches over that path, so walking it is walking *through*
    // something. The footprint is the posts, never the span — you go under an
    // arch, and a solid rectangle across it would be a wall you cannot see.
    for (const [x, seed] of [
      [-4.5, 0x50a1],
      [4.5, 0x50a2],
    ] as const) {
      const arch = trellisArch(3.2, 2.5, seed);
      arch.position.set(x, 0, -2.6);
      shell.add(arch);
      // Its posts and its hoop solid as drawn (#891); the roses on it are
      // flowers, and stay air.
      this.physics.solid(trellisArchTimber(arch), 'mesh', 'hotel rose arch');
      for (const side of [-1, 1]) {
        this.props.footprint(room, { x: x + side * 1.6, z: -2.6, radius: 0.22, top: 2.5 });
      }
    }

    // Hedges along the north wall, either side of the windows' light, and a
    // pair marking the room's south corners.
    for (const [x, z, length, seed] of [
      [-6.4, -6.4, 5.4, 0x50b1],
      [6.4, -6.4, 5.4, 0x50b2],
      [-7.4, 5.6, 4.6, 0x50b3],
      [7.4, 5.6, 4.6, 0x50b4],
    ] as const) {
      this.props.place(shell, room, hedge(length, seed), {
        x,
        z,
        halfX: length / 2,
        halfZ: 0.31,
        // Bobbles top out around a metre; a hedge's top is foliage, not floor.
        top: 1.0,
      });
    }

    // The pond, off the lane so it is something you walk *to*.
    // Tier 2: the pond's rim laps over the tier-1 lawn.
    const pond = lilyPond(2.1, 0x50c0, 2);
    pond.position.set(6.2, 0, 2.4);
    shell.add(pond);

    // Planters and tufts scattered along the lane's edges. Tufts are ankle
    // height and register nothing: a child who cannot walk over a daisy is a
    // child fighting the floor.
    const tuftRng = new Rng(0x50d0);
    for (let i = 0; i < 14; i += 1) {
      const tuft = flowerTuft(0x50e0 + i * 61, tuftRng.range(0.75, 1.15));
      tuft.position.set(tuftRng.range(-9.4, 9.4), 0, tuftRng.range(-5.4, 6.6));
      shell.add(tuft);
    }

    this.placeProps(shell, room, [
      // x = -9.0, not the lift gap's own -9.2: `doorwayClearanceZones`
      // reaching `DOORWAY_THROUGH_DEPTH` further into the room (18 Aug 2026,
      // the `/hotel-suite` furniture fix) caught this planter 0.04 m inside
      // the west lift doorway's now-deeper zone. Still the same corner spot,
      // just clear of it.
      { prop: () => crystalPlanter(0x50f1, PALETTE.woodLight, [PALETTE.leafMid, PALETTE.grass, PALETTE.blossomPink]), x: -9.0, z: 0.4 },
      // z = -0.6, where it always stood. Its top (1.63 m) is 0.3 m off the bathroom nook's south partition (2.2 m), whose top is a step under the
      // nook's roof (2.64 m), whose top is a step under the wall's (3.2 m): a stair out of the room, which on 9 Dec 2026 (#891) this planter was moved
      // 3.2 m south to get rid of. The room's ceiling (`ceilings.ts`, 10 Dec) is what keeps her off the wall tops now, over every prop there could be —
      // she climbs the stair as far as feet 2.07 m and the slab cuts the jump onto the nook's roof short — so the planter is back
      // (`check:solids` core, garden: no roof reached, 0 one-way; with the ceilings taken out, 42 and 139 again).
      { prop: () => crystalPlanter(0x50f2, PALETTE.woodLight, [PALETTE.leafMid, PALETTE.grass, PALETTE.flowerYellow]), x: 9.2, z: -0.6 },
      { prop: () => flowerTuft(0x50f3, 1.6), x: -2.4, z: 5.4, radius: 0.4 },
    ]);

    // A bench to sit and look at the pond from. It is a sofa in the room's own
    // accent, which is what a garden bench is in this game's language.
    this.props.place(shell, room, sofa(2.4, room.theme.accent, PALETTE.blossomWhite), {
      x: 2.2,
      z: 5.2,
      ...sofaPlan(2.4),
    });

    this.hangOnWalls(shell, room, {
      north: [-9.8, 9.8],
      west: [-4.2, 4.2],
      // **Not on the west wall at all any more.** First it could not hang at
      // z = 0 (the lift's own doorway — a painting across the lift doors,
      // `check:hotel`'s find); then z 2.9 turned out to sit *beside* the
      // doorway with its "Look" zone still covering the boarding band by
      // 1.7 m, eating taps aimed at the lift (tap-spacing rule, 8 Aug 2026).
      // The north wall's stretch between two panes has room to stand and
      // nothing to fight with.
      pictures: [{ wall: 'north', along: 6.3, width: 1.6, height: 1.2, seed: 0x50c1 }],
    });
    // Six ladder steps, not four: this arrow crosses the stacked lawn rug.
    this.paintArrow(shell, 6.4, -2.6, -room.halfX + 2.5, 0, 6 * DECAL_STEP);

    // The bathroom (issue #272, own-room rewrite issue #281) — against the
    // (grown) east wall, between the two hedges (spanning x 3.7–9.1 both
    // north and south, half-depth 0.31 at z ±6.4) and well clear of the pond
    // (x 4.1–8.3, z 0.3–4.6). `room.partitions` closes all four sides now:
    // the same two north/south walls the old nook had, plus a third on the
    // west (previously open) side carrying the door — the floor grew 1.4 m
    // east so this room has real depth instead of the old nook's bare
    // corner-of-two-walls.
    //
    // The doorway's clearance zone (reach 1.24 m from x = 8.35) still eats
    // into the room along X, so the fixtures sit east of x = 9.59 — every
    // fitting also keeps a full `PLAYER_RADIUS` (0.62 m) clear of every wall
    // *centreline* and of every other fitting's own collider, the margin
    // `check:hotel` probe 21 actually measures (a child standing on the pan
    // must not be shoved by the wall or the basin beside it).
    // A tighter pick radius than the suite's own 1.8 m default — this small
    // a room puts the "Use" zone within a finger of its own doorway
    // (`check:tap-spacing`'s rule) at the default radius.
    const rect = clearFloorAround(room, 11.1, -2.6);
    this.buildBathroomFixtures(shell, room, rect, 11.1, -2.6, 9.8, -2.6, 11.6, -3.7, -Math.PI / 2, 0.9);
  }

  /**
   * **Floor 33 — the ocean floor.** Under the sea, thirty-three storeys up.
   *
   * The trick this room plays is the one Floor 50 plays with its clouds, and it
   * is only available because hotel rooms are open-topped: the **shoal swims
   * above the wall line**, where the iso camera looks straight at it and where
   * nothing a child does can reach it. Everything at floor level — seaweed,
   * treasure, a sandy floor — is scenery she walks between; everything
   * overhead is the bit that says *under the sea*, and it costs no collision at
   * all.
   */
  private dressOcean(): void {
    const room = OCEAN_FLOOR;
    const shell = this.roomShell(room);
    const fishColours: readonly number[] = [
      PALETTE.markerLemon,
      PALETTE.flowerRed,
      PALETTE.markerPink,
      PALETTE.markerMint,
      PALETTE.flowerYellow,
    ];

    // The sandy sea bed, laid over the deep-water plate — the room's floor
    // colour survives as a border, exactly as the lobby's mosaic does.
    const sand = roundRug(5.2, PALETTE.pathSand, PALETTE.pathSandDark);
    sand.position.set(0, 0, 1);
    shell.add(sand);

    // Portholes, round the room's own declared windows. The pane is the
    // window; this is the brass. See `porthole`'s header for why the two are
    // not one mesh.
    for (const x of OCEAN_FLOOR.windows.north?.at ?? []) {
      const ring = porthole(1.15);
      ring.position.set(x, 1.85, -room.halfZ + 0.34);
      shell.add(ring);
    }
    for (const z of OCEAN_FLOOR.windows.west?.at ?? []) {
      const ring = porthole(1.15);
      ring.position.set(-room.halfX + 0.34, 1.85, z);
      ring.rotation.y = Math.PI / 2;
      shell.add(ring);
    }

    // The shoal, swimming over the wall line. Angled a little off horizontal
    // and all leaning the same way, because a shoal is a shoal precisely
    // because everybody in it is going the same way.
    const shoalRng = new Rng(0x60a0);
    for (let i = 0; i < 11; i += 1) {
      const fish = fishShape(shoalRng.range(0.5, 0.95), shoalRng.pick(fishColours));
      fish.position.set(
        shoalRng.range(-8, 8),
        shoalRng.range(3.5, 5.4),
        shoalRng.range(-6.5, 4),
      );
      fish.rotation.z = shoalRng.range(-0.24, 0.24);
      shell.add(fish);
    }

    // A few more at child height on the far wall, so there is something to look
    // at from standing on the floor as well as from looking up.
    const wallRng = new Rng(0x60b0);
    for (const [x, y] of [
      [-8.2, 2.2],
      [-3.4, 2.6],
      [3.4, 2.15],
      [8.2, 2.55],
    ] as const) {
      const fish = fishShape(0.72, wallRng.pick(fishColours));
      fish.position.set(x, y, -room.halfZ + 0.3);
      fish.rotation.z = wallRng.range(-0.2, 0.2);
      shell.add(fish);
    }

    // Seaweed in the corners and along the walls — this floor's crystal
    // cluster, and placed the same way.
    this.placeProps(shell, room, [
      { prop: () => seaweed(0x60c1, 1.2), x: -8.4, z: -6.4 },
      { prop: () => seaweed(0x60c2, 1.1), x: 8.4, z: -6.4 },
      // Moved from (-8.6, 6.4) to (-6.0, 7.2) (issue #281) — the bathroom's
      // own room now occupies exactly that corner, growing a real south wall
      // out to z = 6.8; the old spot first sat inside the doorway's
      // clearance zone, and once nudged along the wall to clear that, sat
      // inside the wall's own collider instead (the wall physically stands
      // there now — this decoration cannot). East of the bathroom's own east
      // wall (x = -7.6) instead, still low in the room's south end.
      { prop: () => seaweed(0x60c3, 1), x: -6.0, z: 7.2 },
      { prop: () => seaweed(0x60c4, 1.25), x: 8.6, z: 6.2 },
      { prop: () => seaweed(0x60c5, 0.9), x: -2.6, z: -6.6 },
      { prop: () => seaweed(0x60c6, 0.95), x: 3.2, z: -6.6 },
      {
        // x nudged from -6.4 to -5.4 (issue #281) — sat squarely inside the
        // new bathroom doorway's clearance zone, which reaches from the
        // wall at x = -7.6 out to -6.36 (`check:hotel` found this: prop at
        // local (-6.4, 3.6), fully inside).
        prop: () => crystalPlanter(0x60c7, PALETTE.waterFoam, [PALETTE.markerMint, PALETTE.bubbleSkin, PALETTE.waterTop]),
        x: -5.4,
        z: 3.6,
      },
      {
        prop: () => crystalPlanter(0x60c8, PALETTE.waterFoam, [PALETTE.bubbleSkin, PALETTE.markerSky, PALETTE.waterTop]),
        x: 6.4,
        z: 3.6,
      },
    ]);

    // Somewhere to sit and watch the fish, in the room's own mint.
    this.props.place(shell, room, sofa(2.8, room.theme.accent, PALETTE.blossomWhite), {
      x: 0,
      z: 5.4,
      ...sofaPlan(2.8),
    });
    // Tier 1: the mat lies on the sandy sea bed, not beside it.
    const mat = roundRug(2.2, PALETTE.markerSky, PALETTE.bubbleSkin, 1);
    mat.position.set(0, 0, 3.4);
    shell.add(mat);

    this.hangOnWalls(shell, room, {
      north: [],
      west: [-1.8, 1.8],
      pictures: [],
    });
    this.paintArrow(shell, 4.6, 0, -room.halfX + 2.5, 0);

    // The bathroom (issue #272, own-room rewrite issue #281) — against the
    // (grown) west wall, above the lift gap (z ±1.6, cleared by 0.4 m — see
    // `layout.ts`). Now a real four-sided room: the north wall shifted from
    // the old nook's z = 1.6 to 2.0 to clear the lift gap, the south wall
    // pushed on to z = 6.8 (see `layout.ts` — there was room to spare before
    // `halfZ`), and a third wall on the east (previously open) side carries
    // the door.
    //
    // The doorway's clearance zone (reach 1.24 m from x = −7.6) eats into
    // the room along X, so the fixtures sit west of x = −8.84. The pan sits
    // near the room's south end, far from *two* neighbours at once: the
    // lift alcove's own boarding band to the north (`hotelDoorBands`,
    // reaching to z ≈ 2.6) and this room's own doorway band, centred on the
    // door at z = 4.0 — `check:tap-spacing` ruled out every more central
    // position. It sits a full body's width off the south wall (z = 6.8),
    // not flush against it — `check:hotel` found the wall's own face
    // shoving a standing child sideways at the position tried first. The
    // stand spot sits north-east of the pan rather than level with it —
    // `check:hotel` found a level stand spot inside the west wall's own
    // rounded end-cap (a wall's collision then reached past its
    // segment's literal endpoint), the same class of
    // bug the breakfast room's stand spot hit.
    const rect = clearFloorAround(room, -9.7, 3.5);
    // Tighter still than the lobby/garden nooks' 0.9 m — this nook has both
    // the lift alcove *and* its own doorway for neighbours.
    this.buildBathroomFixtures(shell, room, rect, -10.1, 5.6, -9.0, 4.8, -9.8, 2.9, Math.PI / 2, 0.6);
  }

  private dressSuite(): void {
    const shell = this.roomShell(SUITE);

    // **One bed per bedroom now.** The suite is four rooms (Jim, 7 August
    // 2026), so the three beds that used to stand in a row along one wall get
    // a room each — which is what makes "which is my bed" a question with a
    // door on the answer. Each still keeps its own rainbow band, and the
    // jumpy-jumpy platform on top is unchanged.
    //
    // The positions live in `layout.ts` because `check:hotel` needs them too;
    // it used to keep its own copy and all three went stale the day the suite
    // was split.
    const spots = SUITE_BED_SPOTS;
    spots.forEach(([x, z], index) => {
      const bed = createHotelBed();
      repaintPart(bed.root, 'bed-blanket', ART.rainbow[index * 2] ?? PALETTE.markerMint);
      // **Solid, like everything she can see** — and so somewhere to land:
      // Eleri's "sleep, or go jumpy jumpy!" is a hop onto the mattress now.
      // A bed used to be the one piece of furniture placed soft, a walkable
      // plate with no body, because a wall round a hollow box would have
      // caught her at its rim; a box is filled now and its top is where her
      // feet come to rest (`CharacterBody`), so the bed is one solid like
      // the sofa beside it. Its keep-out and the nap's stand spot in front of
      // it (`interactZones`) are unchanged.
      this.props.place(shell, SUITE, bed.root, {
        x,
        z,
        halfX: SUITE_BED_HALF_X,
        halfZ: SUITE_BED_HALF_Z,
        top: BED_MATTRESS_TOP,
        // As drawn (#891): she lands on the mattress, not on a box to the
        // pillow's top.
        shape: 'mesh',
      });
      const id = `bed-${index}`;
      // The tucked blanket she naps under, in the bed's own rainbow, hidden
      // until `nap` shows it — built here so a bed and its blanket can never
      // drift apart.
      const blanket = napBlanket(ART.rainbow[index * 2] ?? PALETTE.markerMint);
      blanket.position.set(x, 0, z);
      blanket.visible = false;
      shell.add(blanket);
      this.beds.push({ model: bed.root, x: SUITE.originX + x, z: SUITE.originZ + z, id, blanket, bedIndex: index });
    });

    // A bedside table and its little crystal lamp beside each bed, solid
    // as it is drawn (`bedsideTable`).
    for (const x of SUITE_BEDSIDE_X) {
      const table = bedsideTable();
      this.props.place(shell, SUITE, table.model, {
        x,
        z: SUITE_BEDSIDE_Z,
        radius: BEDSIDE_TABLE_RADIUS,
        ...measureTop(table.model),
        drawn: table.solids,
        what: BEDSIDE_KIND,
      });
    }

    // **Her walk-in wardrobe**, in her own bedroom (Jim, 16 Dec 2026) — solid
    // as it is drawn, its case, doors, every garment and hat of it, round an
    // empty floor she walks into. Where it stands is `layout.ts`'s
    // (`SUITE_WARDROBE`), because the pet beds keep clear of it.
    const wardrobe = createWardrobe(SUITE_WARDROBE.width / 2 - SUITE_WARDROBE.panel);
    const wardrobeFoot = wardrobeFootprint();
    const footX = (wardrobeFoot.minX + wardrobeFoot.maxX) / 2;
    const footZ = (wardrobeFoot.minZ + wardrobeFoot.maxZ) / 2;
    // Drawn from the line its doors hinge on; placed by the middle of its footprint.
    wardrobe.root.position.set(SUITE_WARDROBE.x - footX, 0, SUITE_WARDROBE_FRONT_Z - footZ);
    const wardrobeStands = new Group();
    wardrobeStands.add(wardrobe.root);
    this.props.place(shell, SUITE, wardrobeStands, {
      x: footX,
      z: footZ,
      halfX: (wardrobeFoot.maxX - wardrobeFoot.minX) / 2,
      halfZ: (wardrobeFoot.maxZ - wardrobeFoot.minZ) / 2,
      top: SUITE_WARDROBE.height,
      solidAs: wardrobe.pieces.map(({ name, geometry }) => ({
        drawn: wardrobe.inside,
        // The case is hollow, a bag's straps stand over it with a dip between, and the Flower Crown is a ring.
        shape: /^(case|bag|hat flower) /.test(name) ? 'mesh' : 'hull',
        part: { within: wardrobe.inside, geometry },
      })),
      what: WARDROBE_KIND,
    });
    this.wardrobeDoors = new WardrobeDoors(this.physics, wardrobe.doors, wardrobe.inside, WARDROBE_KIND);

    // The pets' wardrobe, behind her bed; see `petWardrobe.ts`.
    this.dressPetWardrobe(shell);

    // **A pet bed for each pet she owns**, in the middle bedroom — Eleri's
    // own brief for the bed (one shared four-poster, occupied), grown by
    // issue #275 into one each. See `dressPetBeds`.
    this.dressPetBeds(shell);

    // The rainbow rug, in the hall between the bedrooms and the lounge, under
    // the disco ball — which is where a child actually stands when the ball is
    // spinning, and now also the first floor she steps onto through her door.
    //
    // **Sized from the hall it lies in, never by hand.** It used to be a
    // hand-sized 2.6 m radius in a hall whose clear half-width is 1.5 m, so
    // it ran a metre under both partitions and surfaced in the rooms beyond
    // — Jim: *"The rainbow rug goes under the walls."* `clearFloorAround`
    // owns the answer now; the ring keeps its old proportions (cream core
    // 0.8 : band 0.3) at whatever radius the hall actually has.
    const HALL_RUG_X = -3.4;
    const hall = clearFloorAround(SUITE, HALL_RUG_X, 0);
    const hallRadius =
      Math.min(HALL_RUG_X - hall.minX, hall.maxX - HALL_RUG_X, -hall.minZ, hall.maxZ) -
      RUG_CLEARANCE;
    const mat = rainbowRug(hallRadius * (0.8 / 2.6), hallRadius * (0.3 / 2.6));
    mat.position.set(HALL_RUG_X, 0, 0);
    shell.add(mat);

    this.dressLounge(shell);
    this.dressBathroom(shell);

    const suiteCrystals: readonly number[] = [
      PALETTE.markerPink,
      PALETTE.markerLilac,
      PALETTE.markerMint,
      PALETTE.markerSky,
    ];
    // Where they stand is `layout.ts`'s (`SUITE_CRYSTAL_SPOTS`), because the
    // pet beds keep clear of them.
    const crystals = SUITE_CRYSTAL_SPOTS;
    this.placeProps(shell, SUITE, [
      { prop: () => crystalCluster(0x40b1, crystals.westCluster.scale, suiteCrystals), ...crystals.westCluster },
      { prop: () => crystalCluster(0x40b2, crystals.eastCluster.scale, suiteCrystals), ...crystals.eastCluster },
      { prop: () => crystalPlanter(0x40b3, PALETTE.markerPink, suiteCrystals), ...crystals.bathroomPlanter },
    ]);
    // The east one halfway between the middle bedroom's pane and her
    // wardrobe, which stands in the room's north-east corner (20 Dec 2026)
    // over where it used to hang (+8.4).
    const northPanes = SUITE.windows.north;
    const paneEast = northPanes
      ? Math.max(...northPanes.at.filter((x) => x < wardrobeFoot.minX)) + northPanes.width / 2
      : wardrobeFoot.minX - 4;
    this.hangOnWalls(shell, SUITE, {
      // Threaded between the three north windows, in the middle bedroom either
      // side of its pane (−5.45…−3.25); ±3.6 before the suite grew 1.5×.
      north: [-8.4, (paneEast + wardrobeFoot.minX) / 2],
      // The south sconce moved off z = 5.6 when the west pane did (the pane
      // now spans 5.15–6.65 there — see `SUITE.windows`); 3.6 lights the
      // bathroom from beside its own wall junction instead of from on the
      // glass. The north one, −5.2, is clear of the painting (−8.75…−7.25).
      west: [-5.2, 3.6],
      // One west painting, in bedroom 1 — at −4.8 for the corridor doorway's
      // full finger of tap clearance (8 Aug 2026), and −8.0 since the suite
      // grew (19 Dec 2026): the bedroom's pet beds stand against this wall
      // now, and the spot 1.9 m out from −4.8 where she stands to look was
      // 0.16 m inside the second one. −8.0 is between the two rows, a
      // walkway wide (`PET_BED_WALKWAY`), and further from the door. Its old twin at +4.8 went
      // with the bathroom: that stretch of wall now holds the bathroom's
      // window, and a painting's "Look" zone in there would crowd the
      // bathroom's own tap targets (`world/tapSpacing.ts`).
      pictures: [{ wall: 'west', along: -8.0, width: 1.5, height: 1.15, seed: 0x40c1 }],
    });

    // Over the hall, where all four rooms can see it. **Checked against
    // issue #307's beam-reaches-the-walls fix and left alone on purpose**:
    // this hall is a full-width strip of the *suite* (`SUITE.halfX`), not
    // a room of its own, and the ball hangs 3.4 m off the promenade — a beam
    // actually reaching the end walls would be a rafter tens of metres long
    // over a 3.4 m-deep hall, wildly out of scale for what is a small connecting space, not the
    // lobby's double-height room the issue was about. Default (unscaled)
    // 3.2 m beam stays.
    this.hangDiscoBall(shell, -3.4, SUITE.wallHeight + 0.9, 0);
  }

  /**
   * A small pet bed for every pet she owns, in a row in the middle bedroom —
   * Eleri's original brief (*"half-human half-cat bed … with a pillow and a
   * blanket and even a toy"*) was one shared four-poster with one pet in it;
   * issue #275 asks for one each, sized by how many she has actually bought.
   * Issue #274 doubled this bedroom's width for exactly this — a row of beds
   * needs room a single four-poster never did.
   *
   * ## How many, and which kind each one is
   *
   * {@link ownedCompanions} reads the *whole* inventory once, at construction
   * (the hotel's rooms are built once and a bed count that changed mid-visit
   * would be a bed that pops) — every companion that walks behind her, toys
   * and pets alike (Jim, 24 Aug 2026: *"if they follow the character they get
   * a bed"*), not just the one currently out of the backpack, because a bed is
   * about *ownership*. If she owns none yet there is still one bed, same as
   * before: an empty pet bed reads as something missing rather than as
   * something to look forward to.
   *
   * ## Laid out row by row, clear of the human furniture and the doorway
   *
   * `layout.ts`'s `petBedSlots(count)` (alongside `SUITE_BED_SPOTS` for the
   * same reason: `check:hotel` needs it too) hands back one non-overlapping
   * slot per pet, tiled outward from the human bed and bedside table across
   * the bedroom's own real clear floor — never a hand-typed list, because
   * `store.ts` puts no ceiling on how many pets a child can own, and a fixed
   * list silently started placing every pet past its own length on top of
   * the last one (caught in review on #279). `HotelProps.place` still checks
   * every bed against the doorway itself (issue #273's machinery); the slot
   * function only has to keep beds off their neighbours and the walls, which
   * nothing checks automatically.
   *
   * ## A bed she can actually see, whichever of the three she naps in
   *
   * Jim, live play, 18 Aug 2026, from `/hotel-suite`: *"the pet didn't get
   * into any bed when I did [went to sleep]."* Every pet bed used to live
   * only here, in the middle bedroom — every pet genuinely did lie down
   * (`Hotel.nap` walks the whole roster, unconditionally on which bed she
   * used), but `Hotel.enterSuite`'s own doc comment has her reaching
   * **bedroom 1's** door first, not bedroom 2's, and a 2.2 m partition plus
   * the fixed camera's field of view put bedroom 2 nowhere she could see it
   * from bedroom 1 or bedroom 3. The data changed; nothing she was looking at
   * did, which reads as exactly what she reported. `check:hotel` probe 16
   * proved the rotation flips correctly at bed 0 the whole time — the one
   * thing it never asked is whether bed 0's own room has a pet bed *in* it.
   *
   * So **every** pet she owns gets a bed of its own in **every** bedroom —
   * `petBedSlots(count, bedIndex)` for 0, 1 and 2, the same function, just
   * told which bedroom rather than defaulting to the middle one. It used to
   * be only the *first* pet that got a bed in the side bedrooms, and that was
   * half of Jim's 23 Aug 2026 report: napping in bedroom 1 with a bunny and a
   * kitten, only the bunny had a bed to walk to there, so the kitten she was
   * actually watching simply vanished and *"a totally different pet"* got
   * into the bed. A pet with no bed in the room she chose is a pet with
   * nowhere to go.
   *
   * The two side bedrooms are smaller and hold fewer beds than the middle
   * one; a companion past that room's own capacity gets no bed *there* and
   * simply stays standing in the line for the nap, which is what it does
   * everywhere else in the park. `petBedSlots` owns that number — it fell
   * when the beds grew to fit the animals (`petBedFit.ts`), which is the
   * right way round: a bed a pet fits in, in a room that holds two of them,
   * beats three beds nothing fits in. The three rooms can never be on screen
   * at once (the fixed camera only ever shows the bedroom she is in), so one
   * companion quietly having a bed in each is not something a child can catch
   * her out on — and only the room she is actually in is ever sent for (see
   * {@link sendPetsToBed}).
   */
  private dressPetBeds(shell: Group): void {
    const companions = this.ownedCompanions();
    for (const bedIndex of [0, 1, 2] as const) {
      for (const [index, slot] of petBedSlots(petBedFit(this.kit), companions.length, bedIndex).entries()) {
        const companion = companions[index];
        if (companion === undefined) continue;
        this.placePetBed(shell, slot.x, slot.z, bedIndex, companion.uid, companion.owner);
      }
    }
  }

  /** One pet bed — furniture, and nothing else. The one placement path
   *  {@link dressPetBeds} uses for every bedroom's row, so there is exactly
   *  one way a pet bed gets built and registered. `bedIndex` and `uid` are
   *  what let {@link sendPetsToBed} tell "the bed she can actually see, for a
   *  pet that is actually out" from every other case — see
   *  {@link petBedRoster}. */
  private placePetBed(shell: Group, x: number, z: number, bedIndex: number, uid: string | null, owner: number): void {
    // Built at the size the animals actually need — `petBedFit.ts` measured
    // the longest companion (1.53 m lying) against the raw asset's own
    // bolster (1.35 m) and works out the factor. Every number below comes off
    // the handle it hands back, so the bed a child sees, the platform she
    // bounces on and the height a companion sleeps at are one measurement.
    const fit = petBedFit(this.kit);
    const bed = createPetBed(this.kit, fit.scale);
    // Solid and standable, like every other flat-topped prop now — QA
    // found it walk-through, and a pet bed is a cushion, which is a thing
    // a child may absolutely bounce onto.
    this.props.place(shell, SUITE, bed.root, {
      x,
      z,
      radius: fit.footprintRadius,
      top: bed.cushionTop,
      // As drawn (#891): a cushion between four posts under a canopy — a
      // hull would roof the cushion over at the canopy's top.
      shape: 'mesh',
    });
    this.petBedRoster.push({
      x,
      z,
      bedIndex,
      uid,
      owner,
      guest: null,
      spot: {
        runUpX: SUITE.originX + x,
        runUpY: 0,
        runUpZ: SUITE.originZ + z + petBedtimeRunUp(petBedFit(this.kit)),
        cushionX: SUITE.originX + x,
        cushionZ: SUITE.originZ + z,
        cushionTop: bed.cushionTop,
      },
    });
  }

  /**
   * Every **companion** she owns, one entry per purchase — *ownership*, not
   * who is currently out of the backpack, which is {@link paradePetKind}
   * below's question instead. Falls back to a single bed's worth (`uid: null`)
   * so a bedroom with nothing bought yet still has a pet bed in it to look
   * forward to (see {@link dressPetBeds}); nothing ever sleeps in that one,
   * because there is nobody to sleep in it.
   *
   * ## Whatever follows her gets a bed — asked of the parade, not re-derived
   *
   * Jim, 24 Aug 2026, deciding this outright: **"if they follow the character
   * they get a bed."** So the filter is `state/store.ts`'s
   * {@link walksInParade} — the *same* function `Parade`'s own `isOut` uses to
   * decide who is in the line — and not a second, narrower rule written out
   * here.
   *
   * It was one, and it was wrong. This asked for `kind === 'pet'`, which is
   * the *shop taxonomy*, while the parade asks "does it walk?". **RiPika**,
   * the starter companion `ui/CharacterCreation.ts`'s
   * `defaultCharacterChoice()` grants every single fresh save, is catalogued
   * `kind: 'toy'`. So on the real default save — the state every actual player
   * of this game is in — `ownedCompanions()` came back empty, every bed in
   * every bedroom was built with `uid: null`, {@link sendPetsToBed} skipped all
   * of them, and the whole pet-bed feature did nothing whatsoever while
   * looking, in code and in every hand-seeded test, entirely correct. Two
   * definitions of one thing, found by a child and not by a check (CLAUDE.md's
   * own most common bug); there is now one definition, and `check:hotel`'s
   * pet-bed probe starts from a real `defaultCharacterChoice()` save so that a
   * second one cannot come back unnoticed.
   *
   * A real purchase carries its own inventory `uid`, which is the whole key:
   * it is what lets {@link sendPetsToBed} find that companion's own live body
   * in the parade. Nothing here needs the *species* — the hotel does not build
   * animals.
   */
  private ownedCompanions(): { readonly uid: string | null; readonly owner: number }[] {
    const mine: { uid: string | null; owner: number }[] = [];
    for (const item of gameStore.get().inventory) if (walksInParade(item.kind)) mine.push({ uid: item.uid, owner: 0 });
    // **And every other child's** (Jim, 1 Jan 2027: both players can do
    // everything): her pets have beds of their own, so they do not take the
    // ones made for player one's. Her own store, never `gameStore`; a `uid`
    // is only unique within one child's things, so a bed is known by whose it
    // is as well. With one player there is nobody else and the list is
    // player one's, in her order, as it always was.
    const all = this.players?.all;
    if (!all || all.length < 2) return mine.length === 0 ? [{ uid: null, owner: 0 }] : mine;
    const each = [mine];
    for (let i = 1; i < all.length; i += 1) {
      const hers: { uid: string | null; owner: number }[] = [];
      for (const item of all[i]!.store.get().inventory) if (walksInParade(item.kind)) hers.push({ uid: item.uid, owner: i });
      each.push(hers);
    }
    // Turn about, each child's first pet before anybody's second: a bedroom
    // holds only so many little beds (`petBedSlots`), and the side ones few,
    // so each child has one by the bed she can see before either has two.
    const owned: { uid: string | null; owner: number }[] = [];
    for (let turn = 0; each.some((list) => turn < list.length); turn += 1) {
      for (const list of each) if (turn < list.length) owned.push(list[turn]!);
    }
    return owned.length === 0 ? [{ uid: null, owner: 0 }] : owned;
  }

  /**
   * **Bedtime**: every pet with a bed in the room she just lay down in walks
   * over to it and gets in — {@link nap}'s pet-side half, and issue #275's
   * *"when the player sleeps, all pets should also go to sleep."*
   *
   * All this does is hand the parade each bed. The pet a child is watching
   * walks there itself, on the same follow spring it walks everywhere else
   * with, and climbs in under its own steam
   * (`entities/parade/ParadeMember.ts`). **One body, one owner** — this class
   * builds no animal, hides none and poses none, so there is nothing here
   * that can disagree with what is on screen. Jim's 23 Aug 2026 report was
   * three symptoms of the one cause this deletes: a stand-in pet flickering
   * against the real one, the stand-in being a different species from the pet
   * she owned, and the stand-in's own hand-placed pose hanging off the bed.
   *
   * **One bed per pet, and only one.** Every pet has a bed in each of the
   * three bedrooms it fits in (see {@link dressPetBeds}) and there is exactly
   * one body per pet, so exactly one of those beds may be sent for.
   * `bedIndex` is the room she pressed Sleep in; see {@link Bed.bedIndex}.
   *
   * ## The room she is in first, the middle bedroom for the overflow
   *
   * Issue #582, Jim, 6 Sep 2026: *"In the hotel bedroom there should be more
   * pet beds, so that when the player goes to sleep, all their pets have
   * somewhere to sleep."* The bed **count** was never the bug — it has been
   * one per companion since #275, derived from the save. The bug is that the
   * two side bedrooms hold **2** pet beds against a catalogue that offers
   * **12** companions, and `Hotel.enterSuite` puts her nearest the *west*
   * bedroom's door, so the room she actually naps in is usually one of the
   * capacity-2 ones. Measured on the built suite, 6 Sep 2026: side bedrooms
   * 6.35 m and 7.15 m of clear floor holding **2** beds each, middle bedroom
   * 14.80 m holding **10**. A side bedroom cannot be tiled into holding
   * twelve — that needs ~12.3 m of width — so this is not a packing problem
   * anyone can solve in the side rooms.
   *
   * So a companion with **no bed in the room she chose** is sent to its bed
   * in the {@link MIDDLE_BEDROOM_INDEX} bedroom instead, rather than being
   * left standing in the line. Jim chose this on 6 Sep 2026 from four costed
   * options, knowing the cost below.
   *
   * **The known cost, recorded rather than hidden.** Those pets are asleep
   * behind a partition she cannot see past — the fixed camera only ever shows
   * the bedroom she is in, and a 2.2 m partition hides 2.8 m of the floor
   * behind it. This is the same objection that was raised on 18 Aug 2026,
   * when *every* pet bed lived in the middle bedroom and a nap taken from
   * bedroom 1 looked exactly like nothing had happened (Jim: *"the pet didn't
   * get into any bed"*). It is different now only in degree: the pets she has
   * room for are in the bed beside her, and only the surplus is next door.
   * It is a deliberate decision, not an oversight — if a child reads it as
   * "my pets vanished" rather than "my pets are next door", the fix is a
   * layout change, not a change here.
   *
   * **Past the middle bedroom's own capacity there is still nowhere**, and
   * that is the one case this cannot answer: a child owning more companions
   * than the middle bedroom holds leaves the remainder standing in the line,
   * exactly as they do everywhere else in the park. {@link petBedShortfall}
   * is what says so out loud rather than letting it pass as success.
   */
  private sendPetsToBed(bedIndex: number): void {
    for (const { uid, spot } of this.petBedsForNapIn(bedIndex)) {
      // Not into a bed the other child's pet is already in: first come, first served.
      if (this.petBedRoster.some((bed) => bed.spot === spot && bed.guest !== null)) continue;
      this.petParade?.sendPetToBed(uid, spot);
    }
  }

  /**
   * **The pets of a child who is not player one go to bed with her**, in the
   * beds that are free: the little beds were made one for each of player
   * one's pets, in each bedroom, and hers take the ones in the bedroom she is
   * asleep in that nobody is in or on the way to, then the middle bedroom's.
   * A pet with no bed left stays up, out in her line.
   */
  private sendHerPetsToBed(stay: Stay, bedIndex: number): void {
    const parade = this.paradeOf(stay);
    if (!parade) return;
    const free = (bed: PetBedEntry): boolean =>
      bed.guest === null && (bed.uid === null || bed.owner !== 0 || this.petParade == null || this.petParade.petBedPhase(bed.uid, bed.spot) === null);
    const beds = [
      ...this.petBedRoster.filter((bed) => bed.bedIndex === bedIndex),
      ...(bedIndex === MIDDLE_BEDROOM_INDEX ? [] : this.petBedRoster.filter((bed) => bed.bedIndex === MIDDLE_BEDROOM_INDEX)),
    ];
    const pets = parade.petsInLine();
    // Nobody borrows a bed that is another pet's of hers tonight, or one of player one's pets that is out with her.
    const spoken = (bed: PetBedEntry): boolean =>
      bed.uid !== null && (bed.owner === stay.index ? pets.some((other) => other.uid === bed.uid) : bed.owner === 0 && this.petParade?.petsInLine().some((other) => other.uid === bed.uid) === true);
    for (const pet of pets) {
      // Her own bed first, in this bedroom and then the middle one (made for her pets if she was playing when the
      // rooms were built); failing that, a free one that is nobody's tonight. Never one a pet out with player one
      // will want: that pet stayed up beside her when another child's had taken its bed (watched, 1 Jan 2027).
      const bed =
        beds.find((candidate) => candidate.owner === stay.index && candidate.uid === pet.uid && free(candidate)) ??
        beds.find((candidate) => free(candidate) && !spoken(candidate));
      if (!bed) continue;
      if (!parade.sendPetToBed(pet.uid, bed.spot)) continue;
      bed.guest = { parade, uid: pet.uid };
      stay.abed.push({ uid: pet.uid, spot: bed.spot, parade });
    }
  }

  /** Her pets up again, and their beds free. */
  private standHerPetsDown(stay: Stay): void {
    for (const { uid, spot, parade } of stay.abed) {
      parade.wakePetFromBed(uid);
      for (const bed of this.petBedRoster) if (bed.spot === spot) bed.guest = null;
    }
    stay.abed.length = 0;
  }

  /**
   * Which bed each companion actually goes to for a nap taken in `bedIndex` —
   * its own bed in that room, or, failing that, its bed in the middle
   * bedroom. **The single owner of that choice**: {@link sendPetsToBed} acts
   * on it, {@link petBedShortfall} counts what it could not place, and
   * `check:hotel` asks it directly, so no two of the three can drift into
   * disagreeing about where a given pet was sent (CLAUDE.md's opening rule —
   * this feature has already been bitten twice by exactly that).
   *
   * At most one entry per companion, by construction: the roster is grouped
   * by `uid` and each group contributes a single bed. A `uid` of `null` is
   * the empty look-forward-to bed a save with nothing bought still gets; it
   * has no body to send, so it is skipped here.
   */
  petBedsForNapIn(bedIndex: number): { readonly uid: string; readonly spot: PetBedSpot }[] {
    const byUid = new Map<string, PetBedEntry[]>();
    for (const bed of this.petBedRoster) {
      // Player one's pets and their own beds: another child's are `sendHerPetsToBed`'s.
      if (bed.uid === null || bed.owner !== 0) continue;
      const list = byUid.get(bed.uid);
      if (list === undefined) byUid.set(bed.uid, [bed]);
      else list.push(bed);
    }
    const sent: { readonly uid: string; readonly spot: PetBedSpot }[] = [];
    for (const [uid, beds] of byUid) {
      const here = beds.find((bed) => bed.bedIndex === bedIndex);
      const overflow = beds.find((bed) => bed.bedIndex === MIDDLE_BEDROOM_INDEX);
      const chosen = here ?? overflow;
      if (chosen !== undefined) sent.push({ uid, spot: chosen.spot });
    }
    return sent;
  }

  /**
   * How many companions a nap in `bedIndex` leaves with **no bed at all** —
   * not in that room and not in the middle bedroom either, because she owns
   * more than the middle bedroom holds.
   *
   * **This exists to be non-zero out loud.** CLAUDE.md: a check that stops
   * covering something must say so on every run, and a feature that stops
   * covering a child's seventh pet is the same disease one layer out. Zero is
   * the ordinary answer for every save anyone has actually played; it stops
   * being zero only past the middle bedroom's own measured capacity, and when
   * it does, `check:hotel` prints the number rather than passing quietly.
   */
  petBedShortfall(bedIndex: number): number {
    const owned = this.ownedCompanions().filter((c) => c.uid !== null && c.owner === 0).length;
    return Math.max(owned - this.petBedsForNapIn(bedIndex).length, 0);
  }

  /**
   * The other end of it: every pet gets up and rejoins the line, and the beds
   * go back to being empty furniture.
   *
   * Every bed, not just this room's: `wakePetFromBed` is a no-op for a pet
   * that never went to bed, so there is no list of "which ones did I actually
   * send" to keep — and a nap that ends while a pet is still walking to its
   * bed has to release that pet too, or it would keep walking to a bed
   * nobody is watching any more.
   */
  private standPetsDown(): void {
    for (const bed of this.petBedRoster) {
      if (bed.uid !== null && bed.owner === 0) this.petParade?.wakePetFromBed(bed.uid);
    }
  }

  /** True once this bed's own pet has actually got in and settled — what a
   *  "Z" glyph and `check:hotel` both ask, answered by the one system that
   *  owns that pet's body rather than by a second clock in this file. */
  private petIsAsleep(bed: PetBedEntry): boolean {
    if (bed.guest) return bed.guest.parade.petBedPhase(bed.guest.uid, bed.spot) === 'asleep';
    return bed.uid !== null && bed.owner === 0 && this.petParade?.petBedPhase(bed.uid, bed.spot) === 'asleep';
  }

  /**
   * One rising, fading pool of "Z" glyphs for the player and one for every
   * pet bed in {@link petBedRoster} — issue #279's follow-up (Jim: *"animated
   * z symbols float off the player and all their pets"*). Built once, here,
   * rather than a fresh mesh every time somebody dozed off: `dressing.ts`'s
   * disco sparkle already has a note about exactly the per-frame-allocation
   * trap that would be.
   *
   * The player's own set reads {@link Player.position} **fresh every frame**
   * (via the closure in {@link napGlyphSleepers}), because she can nap in any
   * of the suite's three beds and only settles into one at `nap()` time; a
   * pet bed's own set is anchored once here, since a pet bed never moves.
   *
   * Called once, after {@link dressSuite} has filled in {@link petBedRoster}
   * — building this first would hand it an empty roster and no pet would
   * ever grow a glyph, the same silent-failure shape CLAUDE.md's "built
   * last, on purpose" note about {@link guests} already warns about.
   */
  private buildNapGlyphs(): void {
    this.napGlyphSleepers.push({
      anchor: () => this.sleeperAnchor(this.mine),
      glyphs: this.makeNapGlyphSet(0x50a1, 'hotel.napGlyph.player'),
    });

    const fit = petBedFit(this.kit);
    this.petBedRoster.forEach((bed, index) => {
      const worldX = SUITE.originX + bed.x;
      const worldZ = SUITE.originZ + bed.z;
      const y = fit.cushionTop + fit.cushionRadius * 0.72 + NAP_Z_PET_Y;
      this.napGlyphSleepers.push({
        // `null` until this bed's own pet has actually walked over, got in and
        // settled — a "Z" over an empty bed, or over a pet still on its way
        // there, is the *look* of the bug the walk exists to fix. Asked of the
        // parade, which owns that pet, rather than of a clock in this file.
        anchor: () => (this.someoneNaps() && this.petIsAsleep(bed) ? { x: worldX, y, z: worldZ } : null),
        glyphs: this.makeNapGlyphSet(0x50b1 + index, 'hotel.napGlyph.pet'),
      });
    });
  }

  /**
   * One sleeper's own trio of Z glyphs, parented to {@link hotelRoot} rather
   * than a room's shell — like {@link guests}, a glyph's position is written
   * in **world** metres every frame, and `hotelRoot` is the only node here
   * with an identity transform. Hidden (`visible = false`) until
   * {@link updateNapGlyphs} first has a live anchor for them.
   *
   * `name` distinguishes the player's own trio from a pet bed's — the same
   * `hotel.<thing>` naming every other built mesh here uses (`hotel.wall`,
   * `hotel.napBlanket`) — so `check:hotel` can find *her* glyphs specifically
   * rather than guessing by proximity, which a pet bed standing near her own
   * bed could easily fool.
   */
  /** Where `stay`'s child's Zs rise from: over her forehead, while she sleeps. */
  private sleeperAnchor(stay: Stay): { x: number; y: number; z: number } | null {
    const player = stay.napping ? this.herOf(stay) : null;
    if (!player) return null;
    // `nap()` pins her position to her *feet* (the foot of the bed) and the
    // sleeping posture swings her whole body back from there along -Z, so the
    // anchor is walked back by her own feet-to-head distance to land on her
    // head (Jim, 24 Aug 2026: *"make the z coming from the player come from
    // their heads not their middle"*), then out to her forehead.
    return {
      x: player.position.x,
      y: player.position.y + NAP_Z_PLAYER_Y + NAP_Z_FOREHEAD_UP,
      z: player.position.z - player.model.headHeight + NAP_Z_FOREHEAD_LESS_BACK,
    };
  }

  /** Whether any child's window look is running, or about to: the park is kept in the scene for it (`Hotel.showsParkOnTv`). */
  someoneAtAWindow(): boolean {
    const { stays } = this;
    for (let i = 0; i < stays.length; i += 1) if (stays[i]?.moment === 'window') return true;
    return false;
  }

  /** Whether any child is asleep in here. */
  private someoneNaps(): boolean {
    const { stays } = this;
    for (let i = 0; i < stays.length; i += 1) if (stays[i]?.napping) return true;
    return false;
  }

  /** A second child's own Zs, made the first time she sleeps: player one's are made with the hotel. */
  private giveNapGlyphs(stay: Stay): void {
    if (stay.glyphs) return;
    stay.glyphs = this.makeNapGlyphSet(0x50a1 + stay.index * 97, 'hotel.napGlyph.player');
    this.napGlyphSleepers.push({ anchor: () => this.sleeperAnchor(stay), glyphs: stay.glyphs });
  }

  private makeNapGlyphSet(
    seed: number,
    name: string,
  ): { readonly mesh: Mesh; readonly phase: number }[] {
    const rng = new Rng(seed);
    const set: { mesh: Mesh; phase: number }[] = [];
    // Every glyph's phase is a launch offset **within one burst window**
    // (`NAP_Z_BURST_SPREAD_SECONDS`), not spread across the whole period —
    // `updateNapGlyphs` then repeats that whole window every
    // `NAP_Z_BURST_PERIOD_SECONDS`. That is what turns three independent
    // glyphs into one cluster that rises together and goes quiet together,
    // per-sleeper jitter keeping the three from launching in perfect
    // lockstep within the burst.
    const stagger = NAP_Z_BURST_SPREAD_SECONDS / NAP_Z_COUNT;
    for (let i = 0; i < NAP_Z_COUNT; i += 1) {
      const mesh = napZGlyph(NAP_Z_SIZE, NAP_Z_COLOUR);
      mesh.name = name;
      mesh.visible = false;
      this.hotelRoot.add(mesh);
      set.push({ mesh, phase: i * stagger + rng.range(0, stagger * 0.6) });
    }
    return set;
  }

  /**
   * The kind of pet walking behind her, or a bunny if there is not one yet —
   * the *parade's* question (the breakfast feast's pet reads this), not
   * {@link ownedCompanions}' "how many does she own" above.
   *
   * **The species is in the catalogue `id`, not in `kind`.** An
   * `InventoryItem`'s `kind` is its *category* — `'pet'`, `'toy'`, `'hat'` —
   * and the species is the second half of ids like `pet.bunny`. So this
   * matches the id's tail against `PET_KINDS`, which means a pet the shop
   * gains tomorrow is recognised here the day it is added, with no table to
   * keep in step.
   *
   * **RiPika now matches, and that is a behaviour change, not a tidy-up.**
   * This comment used to end "a `toy.ripika` in the parade is deliberately not
   * a match: it is paradeable, but it is a toy and it does not sleep." She is
   * `pet.ripika` with `kind: 'pet'` as of 30 August 2026, so the companion
   * every player starts with is now the one the breakfast feast seats and the
   * one that walks to a hotel bed at nap time — where before, a child whose
   * only companion was her starter RiPika got a *bunny* in the bed she had
   * never owned, because this fell through to its default.
   *
   * The beds were already sized for her: `petBedFit.ts` measures every
   * companion in the catalogue, and hers was always the largest footprint in
   * the table (1.12 m × 1.49 m). So nothing here had to grow to let her in.
   */
  /**
   * The pet that eats beside her: **her own companion's model**, built the
   * way `ParadeMember` builds it (the catalogue item's `model()`), with
   * {@link paradePetKind} only as the fallback for a child who owns none.
   * Going through the kind alone seated a bunny for a child whose only pet
   * was an adopted Reptile House snake — `pet.snakeMint` is a catalogue id
   * and deliberately not a `PetKind`, exactly as the comment below records
   * for RiPika — so the feast now asks the item, and the item answers with
   * whatever walks.
   */
  private feastPet(stay: Stay): CreatureHandle {
    const store = this.storeOf(stay);
    for (const item of store.get().inventory) {
      if (item.kind !== 'pet' || !item.following) continue;
      const handle = shopItem(item.id)?.model();
      if (handle && hasWalk(handle)) {
        const fit = measurePetFit(item.id, handle);
        stay.feastDressed = fit && { uid: item.uid, fit, clothes: null };
        return handle;
      }
    }
    return createPet(this.paradePetKind(store));
  }

  private paradePetKind(store: CharacterStore): PetKind {
    for (const item of store.get().inventory) {
      if (item.kind !== 'pet' || !item.following) continue;
      const species = item.id.slice(item.id.lastIndexOf('.') + 1);
      const kind = PET_KINDS.find((known) => known === species);
      if (kind) return kind;
    }
    return 'bunny';
  }

  /**
   * The suite's lounge — Jim, 7 August 2026: *"a lounge with sofa,
   * `createHotelTv` facing sofa AND camera, Game Boy on a low table."* The
   * sofa and telly are the big ones now (`tv/SuiteTv.ts`, Jim 20 Dec 2026);
   * the small cabinet set and its sofa went on 21 Dec. This lays the rug, the
   * Game Boy's table and the corner planters, then builds the big telly.
   */
  private dressLounge(shell: Group): void {
    const FLOOR_Z = 4.9;

    // The rug the room is arranged on — wanting 9 × 5, taking whatever the
    // lounge's clear floor (`clearFloorAround`) actually allows, so the
    // bathroom wall (x = −8.0, moved from −4.2 when issue #274 widened the
    // middle bedroom — see `SUITE.partitions`) can never put a wall on the
    // rug.
    const RUG_X = 2.5;
    const lounge = clearFloorAround(SUITE, RUG_X, FLOOR_Z);
    const rugWidth = Math.min(
      9,
      2 * (RUG_X - lounge.minX - RUG_CLEARANCE),
      2 * (lounge.maxX - RUG_X - RUG_CLEARANCE),
    );
    const rugDepth = Math.min(
      5,
      2 * (FLOOR_Z - lounge.minZ - RUG_CLEARANCE),
      2 * (lounge.maxZ - FLOOR_Z - RUG_CLEARANCE),
    );
    const mat = rug(rugWidth, rugDepth, PALETTE.markerLilac, PALETTE.blossomWhite);
    mat.position.set(RUG_X, 0, FLOOR_Z);
    shell.add(mat);

    // The old small cabinet telly and the sofa turned to face it stood here,
    // at the room's west end and mid-rug, until 21 Dec 2026 — Jim, once the
    // big telly was in: *"old tv: yes, remove it"*. Their history (four sofa
    // positions that each sealed or choked the lounge doorway, issues #273,
    // #278 and #583) is in git; `check:hotel` probes 26 and 31 still own the
    // questions they raised.
    //
    // The low table, with the Game Boy on it.
    const table = createBreakfastTable();
    this.props.place(shell, SUITE, table.root, { x: 3.4, z: FLOOR_Z, radius: 0.6, top: TABLE_TOP });
    const gameBoy = createGameBoy();
    paintGameBoyScreen(gameBoy.screen);
    gameBoy.root.position.set(3.4, 0.74, FLOOR_Z);
    // Turned to face the camera, since it is a 12 cm object seen from ten
    // metres up: square to the lens is the only angle it reads at.
    gameBoy.root.rotation.y = 0.5;
    shell.add(gameBoy.root);

    // A planter in each corner, so the lounge is dressed to the same standard
    // as the rest of the hotel. The east one's x shifted 3.8 m out with the outer wall it hugs when `SUITE.halfX` grew
    // for #274; its west mirror is new, at the same 7.2 m south depth,
    // hugging the (also moved) bathroom wall —
    // otherwise the whole west end of the room, past the telly, was bare
    // floor with nothing standing in it. Both moved into the lounge's grown
    // corners on 19 Dec 2026 (from x −7.1 and 13.6, z 7.2), the same distance
    // off each wall as before — the west one into the far corner of the
    // alcove behind the bathroom, which would otherwise be bare.
    const westPlanter = crystalPlanter(0x41a2, PALETTE.markerPink);
    this.props.place(shell, SUITE, westPlanter, { x: -21.3, z: 10.35, radius: 0.6, ...measureTop(westPlanter) });
    const eastPlanter = crystalPlanter(0x41a1, PALETTE.markerPink);
    this.props.place(shell, SUITE, eastPlanter, { x: 21.0, z: 10.35, radius: 0.6, ...measureTop(eastPlanter) });

    // The big telly and its sofa, in the east half (Jim, 20 Dec 2026: *"sit
    // down and watch a large TV"*) — `tv/SuiteTv.ts`.
    this.suiteTv = new SuiteTv(shell, this.props);
    // Her pets watch with her, in a row in front of the telly: the parade, as the beds have it.
    this.suiteTv.pets = () => this.tvPets();
    this.suiteTv.onWatch = (watch) => this.tvWatched(watch);
    this.suiteTv.firstChild = () => (this.players?.shared ? this.players.first : null);
    this.suiteTv.onBeside = (actor, sat) => {
      if (!sat) this.tvPane?.leave(actor);
      else if (actor.screen) this.tvPane?.join(actor, actor.screen);
    };
  }

  /**
   * The one place a room's own geometry is wired to the castle's toilet code
   * — issue #272: *"every floor needs a bathroom with a toilet, reusing the
   * castle's toilet code."*
   *
   * The models ARE the castle's: `buildPan`, `buildBasin` and
   * `buildPrivacyRoof` are imported from `building/Toilets.ts`, and the rules
   * ride along in the shared `ToiletRoutine` — walk in and the roof slides
   * over you (on before you are out of sight); use it and the flush plays,
   * then the tap while you wash (*"good manners are part of the game"*); the
   * wash beat lifts the roof, and stepping out always clears everything, so
   * it can never trap her. What every room here adds is **real solidity**:
   * the hotel's fixtures go through `place.ts` like every other prop, as the
   * solids they are drawn as (`panParts`, `basinParts`), under a lid her head
   * meets (`privacyRoofSpan`). The castle's toilet room still has none — its
   * screens, pan and basin are drawn with no solid. That was once because
   * the castle's collision was height-blind across decks; it is not any more
   * (its decks are disjoint spaces, CLAUDE.md), so it is simply a gap, written
   * down on PR #722 for its own change.
   *
   * Every caller hands this the room, the rectangle its own walls (real
   * ones, or `layout.ts` partition data) already enclose, and where the two
   * fittings should stand inside it — the walls own the room, the fittings
   * follow. `standX`/`standZ` is the one thing worth choosing with care: it
   * must sit on the nook's own open (doorless) side, or the "Use" chip walks
   * her into a wall instead of the pan.
   *
   * `pickRadius` defaults to the suite's own 1.8 m; the floor nooks — built
   * into corners of rooms that already have chairs and a lift alcove nearby
   * — pass a tighter one where `check:tap-spacing` measures theirs crowding
   * a neighbour (a full finger, `TAP_FINGER_METRES`, is the rule; a smaller
   * pick area is the one knob this call has to buy that back without moving
   * the neighbour).
   */
  private buildBathroomFixtures(
    shell: Group,
    room: HotelRoom,
    rect: ClearRect,
    panX: number,
    panZ: number,
    standX: number,
    standZ: number,
    basinX: number,
    basinZ: number,
    basinYaw = 0,
    pickRadius = 1.8,
  ): void {
    const centreX = (rect.minX + rect.maxX) / 2;
    const centreZ = (rect.minZ + rect.maxZ) / 2;

    // Shiny tiles wall to wall — the castle's "a different sort of place the
    // moment you catch sight of it" — as the bottom rung of the rug ladder,
    // fitted to the clear floor like every rug now is, with a soft mat on the
    // tier above.
    const tiles = rug(
      rect.maxX - rect.minX - 2 * RUG_CLEARANCE,
      rect.maxZ - rect.minZ - 2 * RUG_CLEARANCE,
      PALETTE.glassTint,
      PALETTE.blossomWhite,
    );
    tiles.position.set(centreX, 0, centreZ);
    shell.add(tiles);
    // A mat under the pan, sized to whatever clear floor actually surrounds
    // *where the pan stands* — the suite's own bathroom has room for the
    // full 2.0 × 1.6; the smaller floor nooks take whatever is left. Measured
    // from the pan's own position rather than the rect's total size: the pan
    // is rarely centred in its nook, and a mat sized only off the rect's
    // extent can reach past the nearer wall on one side even while fitting
    // the rect's average easily (check:hotel found exactly this — a rug
    // "reaching under a wall").
    const matWidth = Math.min(2.0, 2 * Math.min(panX - rect.minX, rect.maxX - panX) - 0.2);
    const matDepth = Math.min(1.6, 2 * Math.min(panZ - rect.minZ, rect.maxZ - panZ) - 0.2);
    const bathMat = rug(matWidth, matDepth, PALETTE.markerMint, PALETTE.blossomWhite, 1);
    bathMat.position.set(panX, 0, panZ);
    shell.add(bathMat);
    // The pan and the basin as the solids they are drawn as (`panParts`,
    // `basinParts`): the pan's lid a flat top, its cistern another, the
    // basin's rim an edge with nothing to stand on.
    const pan = buildPan(0, 0);
    const panSolids = panParts();
    this.props.place(shell, room, pan.group, { x: panX, z: panZ, radius: 0.45, parts: panSolids, top: Math.max(...panSolids.map((part) => part.top)) });
    const basin = buildBasin(0, 0);
    const basinSolids = basinParts();
    this.props.place(shell, room, basin.group, {
      x: basinX,
      z: basinZ,
      spin: basinYaw,
      radius: 0.4,
      parts: basinSolids,
      top: Math.max(...basinSolids.map((part) => part.top)),
    });

    const roof = buildPrivacyRoof(
      centreX,
      centreZ,
      rect.maxX - rect.minX,
      rect.maxZ - rect.minZ,
    );
    shell.add(roof.group);
    // **The lid she sees slide over her is a lid her head meets** — the
    // nook's ceiling, a solid band at the roof's own height. She is
    // `KID_HEIGHT` (2.12 m) tall under a 2.42 m lid, so it is what keeps her
    // off the pan's lid and cistern (on the lid her head would be through it)
    // and out of the slot beside them that stepping down off either used to
    // wedge her in (17 Oct 2026): by her height and its, where a
    // `ledge: false` on the pan and basin used to (PR #722). Held off the
    // floor, so the guests walk under it.
    //
    // The lid as drawn (#891), there whether or not it is showing — the
    // nook's ceiling.
    this.physics.solid(roof.group, 'box', 'toilet privacy roof');

    this.bathrooms.set(room, {
      routine: new ToiletRoutine(pan, basin, roof),
      pan: pan.group,
      rect,
      panX,
      panZ,
      basinX,
      basinZ,
      standX,
      standZ,
      pickRadius,
    });
  }

  /**
   * The suite's bathroom — Jim, 8 Aug 2026: *"Add a bathroom using the models
   * and rules from the bathroom in the other big building."* The room itself
   * is partition data in `layout.ts` (the z-run at x = −15.4 and the x-run at
   * z = 8.0 — the bathroom kept its own 6.8 × 6.3 m when the suite grew 1.5×
   * on 19 Dec 2026, see `SUITE.halfX`); `clearFloorAround` turns that into
   * the rectangle below, so the walls own the room and the fittings follow.
   */
  private dressBathroom(shell: Group): void {
    // Any interior point of the bathroom yields its whole clear floor.
    // (−18.8, 4.85): the bathroom's middle, in the suite's south-west corner.
    const rect = clearFloorAround(SUITE, -18.8, 4.85);
    // The pan stands mid-room on its own mat, facing the lens, because the
    // walls this room got are exactly the ones a prop cannot stand against:
    // the east partition hides 2.8 m of floor behind it (2.2 m of wall at the
    // 38° pitch — watched in the browser: a pan by the doorway was simply
    // absent from the frame), the hall wall's west end belongs to the basin,
    // and the west wall is owned by the corridor door's tap band and the
    // pane. Mid-room is also honestly where a child can walk all round it,
    // which is what the mat says. The exact spot keeps the zone's pick area
    // a full finger clear of the bathroom doorway's own band — measured by
    // check:tap-spacing, found the hard way by a phone tap in the doorway
    // selecting the pan instead of walking through. The basin stands west of
    // the doorway, its mirror against the hall wall.
    // panX/standX shifted 3.8 m west with the bathroom wall (see the method
    // header); panZ/basin offsets are untouched since #274 only moved x. Then
    // the suite grew 1.5× (19 Dec 2026) and the bathroom, its own size still,
    // sat 7.4 m further west: (−11.6, 4.6) → (−19.0, 4.6).
    // Her stand spot is behind the pan, clear of its cistern: 1.1 m behind
    // its middle stood her body 0.14 m into the cistern once the cistern was
    // solid as drawn (`panParts`, PR #722) — `check:hotel`'s "asks her to
    // stand inside something solid".
    this.buildBathroomFixtures(
      shell,
      SUITE,
      rect,
      -19.0,
      4.6,
      -19.0,
      4.6 - (panReachBehind() + PLAYER_RADIUS + 0.05),
      rect.minX + 1.1,
      rect.minZ + 0.55,
    );
  }

  /**
   * Whether the player is standing in `room`'s bathroom, by the castle's own
   * generous-margin rule ({@link TOILET_APPROACH} — the roof has to lead
   * her). Only meaningful while she is actually in `room`; {@link update}
   * checks that first.
   */
  private bathroomOccupied(room: HotelRoom, bathroom: Bathroom): boolean {
    // Either child: the roof closes over whoever is in there.
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      if (!visitor.inside || this.roomsNow[i] !== room) continue;
      const x = visitor.player.position.x - room.originX;
      const z = visitor.player.position.z - room.originZ;
      if (
        x >= bathroom.rect.minX - TOILET_APPROACH &&
        x <= bathroom.rect.maxX + TOILET_APPROACH &&
        z >= bathroom.rect.minZ - TOILET_APPROACH &&
        z <= bathroom.rect.maxZ + TOILET_APPROACH
      ) return true;
    }
    return false;
  }

  /**
   * What stands **on** the landing and the gallery — the artist's balustrade,
   * newels and nosing, and the furniture that makes the gallery worth the
   * climb. The rails' *physics* are `buildMezzanine`'s banded colliders;
   * these are their portrait, tiled at exactly `BRIDGE_RAIL_TILE` so the
   * baluster rhythm runs unbroken across every join. The artist's schedule,
   * followed to the tile:
   *
   * - landing front: **6 tiles**, no newels — the curves' own top newels are
   *   the run's ends;
   * - landing sides: **5 tiles** each, a newel at each end;
   * - gallery front: **11 tiles** each side of a 4.06 m gap for the straight
   *   flight, a newel each side of the gap, the last tile buried a quarter
   *   metre in the side wall — overlapping solids, never a part-tile, which
   *   is the one thing the tile cannot do.
   *
   * Everything rail-like drops by `STAIR_SINK` with the flights, so the
   * bridge rail keeps meeting the stair's handrail where it eases level.
   */
  private dressMezzanine(shell: Group): void {
    const plan = LOBBY.mezzanine;
    if (!plan) return;
    // Everything this method makes stands at 3.84 m or 5.44 m — rails,
    // newels, nosings, the gallery's own seating — so it all belongs to the
    // mass that can hide a child underneath, and all of it ghosts together.
    const overhang = this.lobbyOverhang ?? shell;
    const { maxX, minZ, maxZ, height, landing, straight } = plan;
    const tile = BRIDGE_RAIL_TILE;
    // Set in from the edge by half the rail's depth, so the plinth's outer
    // face lands exactly on the edge line — the artist's placing recipe.
    const railInset = 0.115;
    const landingRailY = landing.height + STAIR_SINK;
    const deckRailY = height + STAIR_SINK;

    // Each tile solid as drawn (#891): a railing is a straight panel — its
    // plinth to its handrail, the gaps between balusters closed, as a rail
    // is to a child leaning on it — a newel a post, and the nosing the slab
    // edge's own moulding.
    const physics = this.physics;
    const addRail = (x: number, z: number, yaw: number, y: number): void => {
      const segment = createBridgeRailing();
      segment.root.position.set(x, y, z);
      segment.root.rotation.y = yaw;
      overhang.add(segment.root);
      physics.solid(segment.root, 'box', 'hotel balustrade');
    };
    const addNewel = (x: number, z: number, y: number): void => {
      const post = createBridgeNewel();
      post.root.position.set(x, y, z);
      overhang.add(post.root);
      physics.solid(post.root, 'hull', 'hotel balustrade newel');
    };
    const addNose = (x: number, z: number, yaw: number, y: number): void => {
      const nose = createLandingNosing();
      nose.root.position.set(x, y, z);
      nose.root.rotation.y = yaw;
      overhang.add(nose.root);
      physics.solid(nose.root, 'box', 'hotel landing nosing');
    };

    // --- the landing's front: six tiles between the curves' top newels ------
    const frontHalf = Math.abs(plan.stairs[0]?.centreX ?? 0) - STAIR_RAIL_RADIUS;
    const frontTiles = Math.round((frontHalf * 2) / tile);
    for (let i = 0; i < frontTiles; i += 1) {
      addRail(-frontHalf + (i + 0.5) * tile, landing.maxZ - railInset, 0, landingRailY);
    }
    // The nosing finishes the whole front edge — nine tiles centred, their
    // ends tucked into the curves' string laps. Origin on the edge line,
    // overhang toward the face a child below looks up at.
    const noseTiles = Math.floor((landing.maxX - landing.minX) / tile);
    for (let i = 0; i < noseTiles; i += 1) {
      addNose((i - (noseTiles - 1) / 2) * tile, landing.maxZ, 0, landingRailY);
    }

    // --- the landing's sides: five tiles and a newel each end ---------------
    const sideTiles = Math.round((landing.maxZ - landing.minZ) / tile);
    for (const side of [-1, 1] as const) {
      const railX = side * (landing.maxX - railInset);
      // rotation.y maps the authored +Z face to ±X — outward, over the edge.
      const yaw = (side * Math.PI) / 2;
      for (let i = 0; i < sideTiles; i += 1) {
        addRail(railX, landing.minZ + (i + 0.5) * tile, yaw, landingRailY);
        addNose(side * landing.maxX, landing.minZ + (i + 0.5) * tile, yaw, landingRailY);
      }
      addNewel(railX, landing.minZ, landingRailY);
      addNewel(railX, landing.maxZ, landingRailY);
    }

    // --- the gallery front: tiles from the flight's gap out to the walls ----
    // Eleven per side: ten whole tiles reach 0.77 m short of the wall, and a
    // gap at a rail's end is a place to fall through, so the eleventh runs
    // its surplus quarter-metre *into* the wall's own solid box.
    const gapX = straight.centreX + straight.flankX + 0.02;
    const deckEdgeTiles = Math.ceil((maxX - gapX) / tile);
    for (const side of [-1, 1] as const) {
      const start = side * gapX;
      for (let i = 0; i < deckEdgeTiles; i += 1) {
        addRail(start + side * (i + 0.5) * tile, maxZ - railInset, 0, deckRailY);
        addNose(start + side * (i + 0.5) * tile, maxZ, 0, deckRailY);
      }
      addNewel(start, maxZ - railInset, deckRailY);
    }

    // --- the seating nooks, one each end of the gallery ---------------------
    // Mirrored, because the whole composition below is; both face +Z, out
    // over the balustrade at the statue and the disco ball — the view is the
    // reason to climb, and it is now two flights up instead of one.
    //
    // **Every z here carries `-LOBBY_FOYER_GROWTH`**, same as the rest of the
    // hall/mezzanine composition — these were the one part of it missed when
    // that shift went in: they're hardcoded literals, not derived from
    // `plan`, so they stayed put while the gallery/landing box moved out from
    // under them. That left this whole seating nook floating 7 m south of the
    // deck it used to sit on — no longer over the (now-relocated) landing at
    // all, but hanging in open air above the main lobby floor, where
    // `mezzanineHidesPoint`'s box no longer reaches it. Found by check:hotel
    // probe 25: ground-floor spots the sofa/rug now occluded with nothing
    // fading them.
    for (const side of [-1, 1] as const) {
      const nookX = side * 8.4;
      // Radius fitted to the deck's own clear depth: the north wall's face is
      // at −19.15 (was −12.15 before `LOBBY_FOYER_GROWTH`), and a 1.9 m rug
      // at this centre reached 0.15 m under it — found by probe 19 on the
      // first build of this gallery.
      const nook = roundRug(1.7, LOBBY.theme.accent, PALETTE.stonePinkLight);
      nook.position.set(nookX, height + 0.01, -10.4 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT);
      overhang.add(nook);
      for (const [x, colour] of [
        [nookX - side * 1.2, PALETTE.markerLilac],
        [nookX + side * 1.3, PALETTE.markerPink],
      ] as const) {
        this.props.place(overhang, LOBBY, sofa(2.3, colour, PALETTE.blossomWhite), {
          x,
          y: height,
          z: -10.9 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
          base: height,
          ...sofaPlan(2.3),
        });
      }
      const table = bedsideTable();
      this.props.place(overhang, LOBBY, table.model, {
        x: nookX,
        y: height,
        z: -9.4 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
        radius: BEDSIDE_TABLE_RADIUS,
        base: height,
        ...measureTop(table.model),
        drawn: table.solids,
        what: BEDSIDE_KIND,
      });
    }

    // Planters bookending the gallery, and a pair on the landing's back
    // corners so the stage a child arrives on is dressed without being
    // cluttered — its middle stays clear for the walk to the grand flight.
    // z carries `-LOBBY_FOYER_GROWTH` with the rest of the hall (see the
    // seating-nook comment above — same bug, same fix).
    for (const [x, z, base, seed] of [
      [-11.8, -8.8 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT, height, 0x11a1],
      [11.8, -8.8 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT, height, 0x11a2],
      [-4.1, -7.0 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT, landing.height, 0x11a3],
      [4.1, -7.0 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT, landing.height, 0x11a4],
    ] as const) {
      const planter = crystalPlanter(seed);
      this.props.place(overhang, LOBBY, planter, {
        x,
        y: base,
        z,
        radius: 0.6,
        base,
        ...measureTop(planter),
      });
    }

    // Sconces on the north wall above the deck — the one wall up here, and
    // otherwise three metres of blank paint under the clerestory. Spaced
    // between the panes, never across them.
    for (const x of [-8.4, -3.6, 1.6, 6.4]) {
      const light = sconce(LOBBY.theme.glow);
      light.position.set(x, height + 1.85, minZ + 0.28);
      overhang.add(light);
    }
  }

  // ------------------------------------------------------ dressing helpers

  /**
   * The mosaic plate — Jim's *"an interesting and playful mosaic on the tiles
   * of the floor"*, laid over the room's own floor slab rather than replacing
   * it.
   *
   * A separate `decal` plate, not a map on the slab's material, for two
   * reasons: the slab is a `BoxGeometry` whose UVs run over all six faces, and
   * the plate stops 0.3 m short of every wall so the floor's own themed colour
   * survives as a border. One canvas per 4 m, which puts a tile at ~0.5 m —
   * chunky enough to survive being toon-banded (see `mosaicTexture`).
   */
  private layMosaic(shell: Group, room: HotelRoom): void {
    const width = room.halfX * 2 - 0.6;
    const depth = room.halfZ * 2 - 0.6;
    const METRES_PER_CANVAS = 4;
    const plate = decal(
      new Mesh(
        new PlaneGeometry(width, depth),
        toonMaterial(PALETTE.blossomWhite, {
          map: mosaicTexture(width / METRES_PER_CANVAS, depth / METRES_PER_CANVAS),
          // The same cosy lift `interiorMaterial` gives every other interior
          // surface, in the grout's own colour — a white emissive would wash
          // the tile colours out to pastel mush after dark.
          emissive: PALETTE.stonePinkLight,
          emissiveIntensity: 0.14,
        }),
      ),
    );
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = DECAL_STEP;
    shell.add(plate);
  }

  /** Bowls laid the length of a buffet counter, cycling the three breakfasts. */
  private layBuffet(shell: Group, x: number, z: number, length: number): void {
    const rng = new Rng(0x21b0f);
    const count = 9;
    for (let i = 0; i < count; i += 1) {
      const food = BREAKFASTS[i % BREAKFASTS.length];
      if (!food) continue;
      const bowl = createBreakfastBowl(this.kit, food.kind);
      bowl.root.position.set(
        x - length / 2 + 0.9 + (i / (count - 1)) * (length - 1.8),
        BUFFET_TOP,
        z + rng.range(-0.1, 0.2),
      );
      shell.add(bowl.root);
    }
    // The bowls need no footprint of their own: they stand on the counter,
    // whose own footprint (registered where it was placed) is already between
    // them and anybody who could reach them.
  }

  /**
   * Stands a list of small round props on the floor.
   *
   * A thin wrapper over {@link HotelProps.place} for the case that repeats —
   * a scatter of crystals, all round, all on the floor. The default radius is
   * a crystal cluster's own spread; anything with a different shape is placed
   * directly instead, so the call site shows what shape it is.
   */
  private placeProps(
    shell: Group,
    room: HotelRoom,
    items: readonly { prop: () => Group; x: number; z: number; radius?: number }[],
  ): void {
    for (const item of items) {
      const model = item.prop();
      // Its top, and how much of it she could stand on, measured off what is
      // drawn (`measureTop`): a crystal or a frond comes to a point a few
      // millimetres across, so the width rule finds nothing to stand on —
      // where a guessed 1.4–1.5 m top under a `ledge: false` used to.
      // A knot of separate convex pieces (a crystal cluster) is solid as each piece, not as one hull round all of them.
      const pieces = model.userData[CONVEX_PARTS] === true ? model.children.filter((child): child is Mesh => (child as Mesh).isMesh === true) : [];
      this.props.place(shell, room, model, {
        x: item.x,
        z: item.z,
        radius: item.radius ?? 0.6,
        ...measureTop(model),
        ...(pieces.length > 0 ? { solidAs: pieces.map((drawn) => ({ drawn, shape: 'hull' as const })) } : {}),
      });
    }
  }

  /**
   * Sconces and pictures, on the two walls the camera can actually see.
   *
   * The camera sits at focus + (+X, +Y, +Z), so it looks at the **inside faces
   * of the north (−Z) and west (−X) walls** and at the *outside* of the other
   * two — anything hung on the south or east wall is a prop nobody will ever
   * see. That is why this helper only offers those two.
   */
  private hangOnWalls(shell: Group, room: HotelRoom, plan: WallPlan): void {
    const SCONCE_Y = 1.85;
    for (const x of plan.north ?? []) {
      const light = sconce(room.theme.glow);
      light.position.set(x, SCONCE_Y, -room.halfZ + 0.28);
      shell.add(light);
    }
    for (const z of plan.west ?? []) {
      const light = sconce(room.theme.glow);
      light.position.set(-room.halfX + 0.28, SCONCE_Y, z);
      light.rotation.y = Math.PI / 2;
      shell.add(light);
    }
    // **Real paintings now, and each one is something to walk up to.**
    //
    // Jim, 7 August 2026: he wanted actual artwork rather than the abstract
    // shapes `picture` composes. `paintedPicture` hangs one of five shared
    // canvases (see `dressing.ts` — five, because §7's texture budget is forty
    // for the whole game and this round has already spent three), and every
    // frame also registers itself as somewhere she can stand and look.
    //
    // The frame's own `seed` picks which of the five it gets, so the choice is
    // stable across reloads and spread across the hotel without anybody having
    // to allocate them by hand.
    (plan.pictures ?? []).forEach((frame, index) => {
      const art = frame.seed % ARTWORK_COUNT;
      // **Never across the glass.** Jim, live play, 7 Aug 2026: *"some
      // paintings overlap the windows and clip into them."* The declared
      // spot is only a wish: the same glazed-span authority `glazeWall`
      // builds the panes from decides whether a picture may hang there, and
      // slides it along the wall to the nearest clear stretch when not —
      // so moving a window can never quietly re-cover a painting.
      // `check:hotel` probe 12 measures the built frames against the built
      // panes.
      const along = clearOfGlass(room, frame.wall, frame.along, frame.width, frame.height);
      if (along === null) {
        console.warn(
          `hotel: no clear wall for the ${room.space} ${frame.wall} picture at ${frame.along} — dropped`,
        );
        return;
      }
      const painting = paintedPicture(frame.width, frame.height, art);
      // The way the picture faces, which is also the way the camera has to
      // come at it. North-wall pictures face +Z; west-wall ones face +X.
      const normalX = frame.wall === 'north' ? 0 : 1;
      const normalZ = frame.wall === 'north' ? 1 : 0;
      if (frame.wall === 'north') {
        painting.position.set(along, PICTURE_Y, -room.halfZ + PICTURE_WALL_INSET);
      } else {
        painting.position.set(-room.halfX + PICTURE_WALL_INSET, PICTURE_Y, along);
        painting.rotation.y = Math.PI / 2;
      }
      shell.add(painting);
      this.artworks.push({
        id: `${room.space}-${index}`,
        art,
        x: room.originX + painting.position.x,
        y: PICTURE_Y,
        z: room.originZ + painting.position.z,
        normalX,
        normalZ,
        room,
        painting,
      });
    });
  }

  /**
   * Standing back to look at a painting properly — Jim's *"Look!"*.
   *
   * The same `hotel/cinematic.ts` shot the food moment and the window views
   * use, which is why this is nine lines: come off the wall along the
   * picture's own normal, frame the **whole** canvas (see
   * {@link ART_VIEW_DISTANCE} for the distance/lens pair), hold until she
   * presses something.
   */
  private lookAtArt(art: (typeof this.artworks)[number], by?: Actor): void {
    const stay = this.stayFor(by);
    const player = this.herOf(stay);
    if (!player || player.riding || this.lookedAtByOther(art, stay)) return;
    this.handsOf(stay).cancelWalk();
    // A picture is let go by cutting the shot short: `cancel` runs the undo
    // below, which is where she gets off.
    player.beginRide({ holding: 'a painting', letGo: () => stay.cine.cancel(), companion: 'not a ride' });
    const stand: RideExit = {
      x: art.x + art.normalX * 1.9,
      y: 0,
      z: art.z + art.normalZ * 1.9,
      facing: Math.atan2(-art.normalX, -art.normalZ),
    };
    player.setRidePose(stand.x, stand.y, stand.z, stand.facing ?? 0);
    stay.moment = 'art';
    stay.lookingAt = art;
    // The camera is her eyes for this moment, so the body steps out of the
    // frame entirely. The lens ends 0.3 m in front of where her face is
    // posed — inside the hair shell, a screenful of colour bands (QA, on
    // all three paintings tested) — and no offset that keeps the canvas
    // square-on can also miss a head posed on the canvas's own normal.
    player.group.visible = false;
    stay.cine.play(this.artShotFor(art), () => {
      stay.moment = null;
      stay.lookingAt = null;
      player.group.visible = true;
      player.endRide(stand);
    });
  }

  /**
   * **"Look outside!"** — Jim, 7 August 2026.
   *
   * Every room in this hotel is six hundred metres from the tower it is
   * supposedly inside, so a window cannot simply be transparent: the view has
   * to be *fetched*. The camera goes to the tower's **real position in the
   * park**, at the height this storey would be on its 28 m spire, and looks at
   * the fountain — so Floor 50's window really is higher than Floor 1's, and
   * both are looking at the park a child has actually walked around.
   *
   * ## What has to be true while it is out there, and what does not
   *
   * - **The hotel's own rooms are hidden.** They sit 600 m out — past
   *   `FOG_FAR` (258 m), so they would in fact be fogged to invisibility — but
   *   "invisible because it is far away" is the accident the ferris wheel
   *   found out the hard way when it pushed the fog out and the castle's
   *   insides appeared floating in the middle distance. Hidden outright is a
   *   fact rather than a coincidence.
   * - **The park has to be lit.** `DayNight` switches the sun, the fill and
   *   the ambient off while the player is indoors, so a view of the park taken
   *   from inside would be a view of an unlit park. `playerIsInside` reports
   *   false for the duration — see its own doc comment.
   * - **The fog does not need touching**, and deliberately is not. The whole
   *   park is about 110 m across and `FOG_NEAR` is 132 m, so nothing in this
   *   shot ever reaches the fog at all. The ferris wheel's `setSpaceFactor`
   *   would have brought the stars out over an afternoon.
   */
  private lookOutside(room: HotelRoom, by?: Actor): void {
    const stay = this.stayFor(by);
    const player = this.herOf(stay);
    if (!player || player.riding) return;
    const eye = this.windowVantage(room);
    const hands = this.handsOf(stay);
    // **With two players the look is in her own picture**: the hotel stays
    // drawn for the other child, and her picture alone is the park's
    // (`looksOut`, which `worldScope.pictureSpace` and `Hotel.showsParkOnTv`
    // ask). With one, the hotel is hidden outright, as it always was.
    const own = this.players?.shared === true && this.actorOf(stay)?.screen != null;
    const over = (): void => {
      stay.moment = null;
      stay.out = false;
      this.hotelRoot.visible = this.occupancy.any;
    };

    hands.cancelWalk();
    // She stays where she stood to look, and gets off there.
    const stood: RideExit = {
      x: player.position.x,
      y: groundUnder(this.physics, player.position.x, player.position.z, player.position.y + FEET_LOOK),
      z: player.position.z,
      facing: player.facing,
    };
    const holder: RideHolder = {
      holding: 'a window view',
      // A look out of the window, not a ride.
      companion: 'not a ride',
      letGo: () => {
        // Mid-shot, `cancel` runs the undo below. Before the iris has reached
        // its middle there is no shot yet: get her off now, and the midpoint
        // sees she is no longer this window's and starts nothing.
        if (stay.cine.running) {
          stay.cine.cancel();
          return;
        }
        over();
        player.endRide(stood);
      },
    };
    player.beginRide(holder);
    stay.moment = 'window';

    // Behind the soft fade, both ways — the camera is jumping four hundred
    // metres and an ease would be a flight over the void between the spaces.
    hands.iris(() => {
      if (player.rideHolder !== holder) return;
      // **With one player, a plain false**: the shot is the whole screen's,
      // and the hotel's insides must not hang in it. With two, each picture
      // draws its own child's space and hers is the park's for the look: the
      // hotel stays drawn and alive for the other child.
      if (own) stay.out = true;
      else this.hotelRoot.visible = false;
      stay.cine.play(
        {
          from: eye,
          to: eye,
          lookAt: new Vector3(PLAZA.x, 2, PLAZA.z),
          easeSeconds: 0,
          holdSeconds: null,
          // A slow orbit of the fountain, so the park moves and it reads as a
          // view rather than a photograph.
          drift: 0.045,
          fov: 46,
        },
        () => {
          over();
          player.endRide(stood);
        },
      );
    });
  }

  private roomShell(room: HotelRoom): Group {
    const name = `hotel:${room.space}`;
    const shell = this.hotelRoot.children.find((child) => child.name === name);
    if (!shell) throw new Error(`hotel: no shell built for ${room.space}`);
    return shell as Group;
  }

  /**
   * Hangs a disco ball, and — if asked — makes it actually light the room.
   *
   * Jim, 7 August 2026: the lobby's ball should be *"3x size"* and *"should
   * actually project light around the room"*. A mirror ball that only spins is
   * a spinning ornament; what a child is looking for is the beams going round
   * the walls, and there is no way to fake that with an emissive.
   *
   * So the lit version parents {@link DISCO_BEAMS} narrow `SpotLight`s to the
   * **rotating group itself**: they inherit the spin for free, at no per-frame
   * cost, and their cones sweep the room the way the real thing does. Each one
   * needs its target in the graph too — a three.js spot light points at an
   * `Object3D`, not at a direction — and both go under `spin`, so the pair
   * cannot fall out of step.
   *
   * **They are switched off unless she is in the room.** The park's own point
   * lights are already the biggest lighting cost it has (ORDER-OF-WORK's note:
   * fourteen of them, and the ferris wheel's is the brightest thing in the
   * game), so five more that burn while a child is out on the lawn would be
   * five for nothing. `Hotel.update` toggles the group — see {@link discoLit}.
   *
   * **The beam must reach real walls.** Issue #307, Jim playing the lobby:
   * *"the disco ball has these horizontal supports holding it up that just
   * stop in mid-air - can we extend these out to the walls please?"* The
   * default 3.2 m length is sized for a small room where that happens to
   * clear both walls without anyone measuring; the lobby is 26 m wide and a
   * 9.6 m beam (3.2 × its scale of 3) centred on the ball left both ends
   * floating in 8 m of open air. `beamSpan`, when a caller passes one, is the
   * real full width to build (wall centreline to wall centreline, so each end
   * embeds half a wall's thickness rather than stopping short with a visible
   * gap) — computed by the caller from the room's own `halfX`, the one owner
   * of that number, rather than guessed here.
   */
  private hangDiscoBall(
    shell: Group,
    x: number,
    y: number,
    z: number,
    options: {
      readonly scale?: number;
      readonly lit?: boolean;
      readonly room?: HotelRoom;
      readonly beamSpan?: number;
    } = {},
  ): void {
    const scale = options.scale ?? 1;
    // A slim beam carries the ball — the rooms are open-topped, so there is
    // no ceiling to hang it from, and a ball on nothing reads as a bug.
    // `beamSpan` overrides the default scale-derived length for a room where
    // that default would not reach the walls — see the doc above.
    const beam = solid(
      new Mesh(
        new BoxGeometry(options.beamSpan ?? 3.2 * scale, 0.16, 0.16),
        softMaterial(PALETTE.stonePinkDark),
      ),
    );
    // Named so `check:hotel` probe 28 can find it and measure its built
    // world-space extent against the room's real walls, rather than trusting
    // the number handed to `beamSpan`.
    beam.name = 'hotel.discoBeam';
    beam.position.set(x, y + 0.08, z);
    shell.add(beam);
    const ball = createDiscoBall(this.kit);
    const spin = new Group();
    spin.position.set(x, y, z);
    spin.scale.setScalar(scale);
    spin.add(ball.root);
    shell.add(spin);
    this.discoBalls.push({ spin });

    if (!options.lit || !options.room) return;

    // **Sparkle.** Facet glints on the ball turning with it, and motes drifting
    // down through the beams. Both instanced, neither allocating per frame —
    // see `createDiscoSparkle`. The glints go under `spin` so they rotate with
    // the facets they are lighting up; the motes go under the shell at the
    // ball's own height, because falling specks that rotated with the ball
    // would be a fairground ride rather than dust in a light beam.
    const ballCentreY = -ball.height * 0.64;
    const sparkle = createDiscoSparkle(0.45, 0x1d15c0);
    spin.add(sparkle.glints);
    sparkle.glints.position.y = ballCentreY;
    sparkle.motes.position.set(x, y + ballCentreY * scale, z);
    sparkle.motes.scale.setScalar(scale);
    shell.add(sparkle.motes);
    this.sparkles.push({ room: options.room, sparkle });

    // The ball's own middle, in the (unscaled) local metres of `spin` — the
    // beams have to leave the ball, not the hook 2.4 m above it.
    const centreY = -ball.height * 0.64;
    const lights: Object3D[] = [];
    for (let i = 0; i < DISCO_BEAMS; i += 1) {
      const angle = (i / DISCO_BEAMS) * Math.PI * 2;
      const colour = DISCO_COLOURS[i % DISCO_COLOURS.length] ?? PALETTE.markerPink;
      const light = new SpotLight(
        colour,
        DISCO_INTENSITY,
        DISCO_REACH / scale,
        DISCO_CONE,
        0.55,
        1,
      );
      light.castShadow = false;
      light.position.set(0, centreY, 0);
      // Down and out: the beam lands on the floor a little way from the ball
      // and sweeps the room as the ball turns. Alternating pitches so the
      // beams do not all trace the same circle.
      const reach = i % 2 === 0 ? 5.4 : 8.2;
      light.target.position.set(
        Math.cos(angle) * reach,
        centreY - 4.6,
        Math.sin(angle) * reach,
      );
      spin.add(light, light.target);
      lights.push(light);
    }
    this.discoLights.push({ room: options.room, lights });
  }

  /**
   * One laid table with a chair on either side.
   *
   * `spin` yaws the whole setting — chairs, bowls and the sit-down pose all
   * take it, because they are all derived from it rather than written down
   * separately. It exists because seven tables at the same yaw is a canteen:
   * Jim asked for the breakfast room to *"vary rotation/position so it doesn't
   * grid"*, and a per-table angle is the cheapest way to buy that.
   */
  private placeBreakfastTable(
    shell: Group,
    room: HotelRoom,
    x: number,
    z: number,
    id: string,
    spin = 0,
  ): void {
    // The table top is 1.2 m across, so a disc is the honest footprint —
    // which is also why `spin` never has to reach the collider.
    const table = createBreakfastTable();
    // TABLE_TOP: a jump onto the breakfast table works, and should.
    this.props.place(shell, room, table.root, { x, z, spin, radius: 0.6, top: TABLE_TOP });
    BREAKFASTS.forEach((food, index) => {
      const bowl = createBreakfastBowl(this.kit, food.kind);
      // Turned so that neither chair has one where its own bowl goes.
      const angle = (index / BREAKFASTS.length) * Math.PI * 2 - spin;
      bowl.root.position.set(x + Math.cos(angle) * 0.3, 0.74, z + Math.sin(angle) * 0.3);
      shell.add(bowl.root);
    });
    [spin, spin + Math.PI].forEach((yaw, index) => {
      const chair = createBreakfastChair();
      const cx = x + Math.sin(yaw) * 1.05;
      const cz = z + Math.cos(yaw) * 1.05;
      // 0.3 m — the seat is 0.44 across and the legs sit inside that, so this
      // is the chair's own outline and not a metre of air around it. Small
      // enough that the zone's stand point (0.9 m out, and a player is 0.62 m
      // wide) is still reachable, which is the number that had to be checked.
      this.props.place(shell, room, chair.root, {
        x: cx,
        z: cz,
        spin: yaw + Math.PI,
        radius: 0.3,
        top: CHAIR_SEAT_Y,
      });
      this.chairs.push({
        model: chair.root,
        x: room.originX + cx,
        z: room.originZ + cz,
        facing: yaw + Math.PI,
        room,
        id: `${id}-${index}`,
        taken: false,
      });
    });
  }

  /**
   * The painted "this way to the lift" arrow — "an arrow showing the way to
   * your floor, on the floors of the hotel" (Eleri).
   *
   * The chevrons are real arrow geometry (`dressing.ts`'s `floorChevron`)
   * rather than the rotated rectangles they started as: QA's note was that
   * from the play camera a rectangle reads as a stripe, not as a direction.
   * They stay the same lemon on every floor on purpose — the *colour* is the
   * wayfinding, and a way-out sign that changes colour per storey is one a
   * child has to re-learn each time she leaves the lift.
   */
  /**
   * `y` rides the decal ladder (`dressing.ts`): four steps clears the rugs a
   * chevron ordinarily crosses; the garden passes six because its arrow runs
   * over the *stacked* lawn rug.
   */
  private paintArrow(
    shell: Group,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    y: number = 4 * DECAL_STEP,
  ): void {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const chevrons = Math.max(2, Math.floor(length / 2.2));
    for (let i = 0; i < chevrons; i += 1) {
      const t = (i + 0.5) / chevrons;
      const chevron = floorChevron(PALETTE.markerLemon);
      chevron.position.set(fromX + dx * t, y, fromZ + dz * t);
      chevron.rotation.set(-Math.PI / 2, yaw, 0);
      shell.add(chevron);
    }
  }
}

// ----------------------------------------------------------------- helpers

/**
 * The glazed stretches of one wall, straight from the room's declaration —
 * **the one owner of "where is there glass"**. Two readers: `glazeWall`
 * builds the panes inside these spans (clipped to the wall's solid spans),
 * and `clearOfGlass` refuses to hang a picture across them. They used to
 * read the declaration independently — which is to say the pictures did not
 * read it at all, and hung straight over the lobby's west window.
 */
function glazedSpans(
  room: HotelRoom,
  side: WallSide,
): readonly { readonly from: number; readonly to: number; readonly sill: number; readonly head: number }[] {
  const plan = room.windows[side];
  if (!plan) return [];
  return plan.at.map((at) => ({
    from: at - plan.width / 2,
    to: at + plan.width / 2,
    sill: plan.sill,
    head: plan.head,
  }));
}

/**
 * Where a picture of `width` × `height` may actually hang on this wall, at or
 * near the declared `along` — slid to the nearest clear stretch when the
 * declared spot would put it over a pane (at the picture's own heights),
 * across the wall's doorway gap, or **behind the room's mezzanine** as seen
 * from the fixed camera, or `null` when the whole wall is spoken for. The
 * declared position is a wish; the glazing, the doorway and the deck overhead
 * are the law.
 *
 * **Issue #271.** A painting hung where `mezzanineHidesPoint` says the deck
 * stands between it and the camera is a painting that is never actually on
 * screen — the highlight ring and the "Look" chip still fire off distance
 * alone, so a child can select and walk to something she can never see. This
 * is exactly the same shape of guard as the glass and the doorway above it:
 * catch the bad spot where the picture is *placed*, so nothing downstream
 * (the highlight, the interact zone, the cinematic "Look!" shot) ever has to
 * know the wall had a shadow on it. `check:hotel` proves the built paintings
 * against the same function, on the built scene, so the two cannot drift.
 */
function clearOfGlass(
  room: HotelRoom,
  side: 'north' | 'west',
  along: number,
  width: number,
  height: number,
): number | null {
  const bandLow = PICTURE_Y - height / 2;
  const bandHigh = PICTURE_Y + height / 2;
  // Panes that share any height with the picture, plus the doorway gap,
  // which is forbidden at every height.
  const forbidden: [number, number][] = glazedSpans(room, side)
    .filter((pane) => pane.sill < bandHigh && pane.head > bandLow)
    .map((pane) => [pane.from, pane.to]);
  const gap = room.gaps[side];
  if (gap) forbidden.push([gap[0], gap[1]]);

  const wallHalf = side === 'north' ? room.halfX : room.halfZ;
  const reach = width / 2 + PICTURE_GLASS_MARGIN;
  // The wall-local point a candidate `at` would actually hang at — the same
  // formula `hangOnWalls` places the mesh with, so the two can never place a
  // picture somewhere different from what this asked about.
  const hidden = (at: number): boolean => {
    if (!room.mezzanine) return false;
    const localX = side === 'north' ? at : -room.halfX + PICTURE_WALL_INSET;
    const localZ = side === 'north' ? -room.halfZ + PICTURE_WALL_INSET : at;
    return mezzanineHidesPoint(room.mezzanine, localX, PICTURE_Y, localZ);
  };
  const fits = (at: number): boolean =>
    at - reach >= -wallHalf + 0.3 &&
    at + reach <= wallHalf - 0.3 &&
    forbidden.every(([from, to]) => at + reach <= from || at - reach >= to) &&
    !hidden(at - reach) &&
    !hidden(at) &&
    !hidden(at + reach);

  if (fits(along)) return along;
  for (let step = 0.1; step <= wallHalf * 2; step += 0.1) {
    if (fits(along + step)) return along + step;
    if (fits(along - step)) return along - step;
  }
  return null;
}

/** The Game Boy's little screen: a green field with a tiny RiPika on it. */
function paintGameBoyScreen(screen: Mesh): void {
  const SIZE = 256;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = hexToCss(PALETTE.markerMint);
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Chunky pixels, which is the whole joke of a Game Boy screen.
  const PIXEL = SIZE / 16;
  ctx.fillStyle = hexToCss(PALETTE.leafDeep);
  for (const [x, y] of [
    [6, 5], [7, 5], [8, 5],
    [5, 6], [6, 6], [7, 6], [8, 6], [9, 6],
    [5, 7], [7, 7], [9, 7],
    [5, 8], [6, 8], [7, 8], [8, 8], [9, 8],
    [6, 9], [8, 9],
    [6, 10], [8, 10],
  ] as const) {
    ctx.fillRect(x * PIXEL, y * PIXEL, PIXEL, PIXEL);
  }

  screen.material = toonMaterial(0xffffff, { map: glbCanvasTexture(canvas), emissive: PALETTE.markerMint, emissiveIntensity: 0.5 });
}

/**
 * What reception says when she hands the key over.
 *
 * Jim, 7 August 2026: *"good afternoon/morning, here is your key, enjoy your
 * stay etc, maybe a bit longer and more embellished."* So: a greeting that
 * knows what time it is, three warm lines that quietly tell her where the good
 * bits are, and *then* the key — which is the beat the rainbow flashes on (see
 * `Hotel.checkIn`'s `cheerAt`).
 *
 * Every line obeys GAME_DESIGN.md's BREVITY RULE on its own terms — one
 * sentence, under fifty characters — because the rule is about the line a child
 * reads at once, not about the total. Six short lines she watches go by is a
 * conversation; one long one is a wall of text.
 */
function checkInLines(timeOfDay: number): readonly string[] {
  return [
    `${greetingFor(timeOfDay)}, and welcome to The Land Hotel!`,
    'Breakfast is on Floor 1, all morning long.',
    'Do visit the garden on 12 and the sea on 33!',
    'Here is your key — the whole top floor is yours!',
    'Enjoy your stay!',
  ];
}

/** …and what she says to somebody who has already checked in. Shorter, warmer. */
function returningLines(timeOfDay: number): readonly string[] {
  return [`${greetingFor(timeOfDay)}! Your room is still Floor 50.`];
}

/**
 * "Good morning", "Good afternoon" or "Good evening", off the park's own clock.
 *
 * `timeOfDay` is `DayNight`'s 0..1 through one day, so the boundaries are noon
 * and six in the evening — the ones a six-year-old would name.
 */
function greetingFor(timeOfDay: number): string {
  const hour = (((timeOfDay % 1) + 1) % 1) * 24;
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Recolours one named part of an authored asset, outline included.
 *
 * The `.glb` owns shape and code owns colour (`art/models/hotelAssets.ts`'s
 * header) — normally through that file's `STYLES` table, which is the right
 * home for "what colour is a bed blanket". This is the other case: *these
 * three beds want three different blankets*, which is a fact about the suite,
 * not about the asset, exactly as the rail cart's lane colour is a fact about
 * the race. Each `hotelMesh` builds its own material, so this touches one bed.
 *
 * **The outline has to move with it.** `addOutline` bakes `inkTint(colour)`
 * into a `MeshBasicMaterial` at build time, so a repaint that skipped it would
 * leave a mint-tinted line drawn round a red blanket — the sort of thing that
 * reads as a lighting bug rather than as a missed line of code.
 */
function repaintPart(root: Group, name: string, colour: number): void {
  const mesh = root.getObjectByName(name);
  if (!(mesh instanceof Mesh)) return;
  const material = mesh.material;
  if (material instanceof MeshToonMaterial) material.color.setHex(colour);
  for (const child of mesh.children) {
    if (child instanceof Mesh && child.material instanceof MeshBasicMaterial) {
      child.material.color.setHex(inkTint(colour));
    }
  }
}

/** "yours", on the suite door's plaque — Eleri's exact word, lowercase. */
function paintYours(plaque: Mesh): void {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#fff3c9';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#3d2b4f';
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('yours', 128, 66);
  plaque.material = toonMaterial(0xffffff, { map: glbCanvasTexture(canvas) });
}

/** The walls of one room as they are said, to be built together: one skin drawn, one never drawn, and a solid a block. */
class RoomWalls {
  private readonly walls = {
    shown: [] as { readonly blocks: readonly WallBlock[]; readonly what: string }[],
    /** The lift's shaft: its own colour, and out of the picture for most of a big room, so it is drawn on its own, from the wall out. */
    lift: [] as { readonly blocks: readonly WallBlock[]; readonly what: string }[],
    /** Solid, and never drawn. */
    hidden: [] as { readonly blocks: readonly WallBlock[]; readonly what: string }[],
  };

  /** One wall, one solid: a block, or a block and what stands proud of it. */
  add(blocks: readonly WallBlock[], what: string, where: 'shown' | 'lift' | 'hidden' = 'shown'): void {
    this.walls[where].push({ blocks, what });
  }

  build(shell: Group, physics: Physics): void {
    const { shown, lift, hidden } = this.walls;
    const blocksOf = (list: readonly { readonly blocks: readonly WallBlock[] }[]): WallBlock[] => list.flatMap(({ blocks }) => [...blocks]);
    for (const [list, beside, after] of [[shown, [], lift], [lift, shown, []], [hidden, [...shown, ...lift], []]] as const) {
      for (const piece of piecesOf(list)) {
        const skin = solid(new Mesh(joinWalls(blocksOf(piece), blocksOf(beside), blocksOf(after)), toonMaterial(0xffffff, { vertexColors: true, lift: true })));
        skin.name = 'hotel.wall';
        skin.visible = list !== hidden;
        shell.add(skin);
        for (const { blocks, what } of piece) physics.solidPart(skin, joinWalls(blocks), blocks.length === 1 ? 'box' : 'mesh', what);
      }
    }
  }
}

/**
 * Walls sorted into the pieces that hang together: every wall that touches
 * another is in its piece, and is drawn in one skin with it. Pieces standing
 * apart are drawn apart, so the ones out of the picture cost nothing.
 */
function piecesOf<T extends { readonly blocks: readonly WallBlock[] }>(walls: readonly T[]): T[][] {
  const touch = (a: WallBlock, b: WallBlock): boolean =>
    a.minX <= b.maxX + 1e-4 && b.minX <= a.maxX + 1e-4 && a.minZ <= b.maxZ + 1e-4 && b.minZ <= a.maxZ + 1e-4 && (a.bottom ?? 0) <= b.top + 1e-4 && (b.bottom ?? 0) <= a.top + 1e-4;
  let pieces: T[][] = [];
  for (const wall of walls) {
    const joins = (piece: readonly T[]): boolean => piece.some((other) => other.blocks.some((a) => wall.blocks.some((b) => touch(a, b))));
    pieces = [...pieces.filter((piece) => !joins(piece)), [...pieces.filter(joins).flat(), wall]];
  }
  return pieces;
}

/**
 * **The rainbow round the suite's walls** — "the room is rainbow coloured, only
 * for the top room": six stripes of `ART.rainbow`, the game's own, one on top
 * of the next, proud of the walls and part of them, turning the corners with
 * them. (With a groove between each, every wall that met them had a comb cut in
 * it: 916 triangles for the suite's walls, not 484.)
 *
 * The north run stops either side of each window, worked out from
 * `SUITE.windows`, so moving a window moves the gap in the rainbow. The west
 * wall, with the front door in it, has none.
 */
function suiteRainbow(side: 'north' | 'south' | 'east' | 'west'): WallBlock[] {
  const panes = SUITE.windows.north;
  const gaps = (panes?.at ?? []).map((at) => [at - panes!.width / 2 - 0.15, at + panes!.width / 2 + 0.15] as const);
  const runs = {
    north: { along: 'x', at: -SUITE.halfZ, inward: 1, end: SUITE.halfX, gaps },
    south: { along: 'x', at: SUITE.halfZ, inward: -1, end: SUITE.halfX, gaps: [] },
    east: { along: 'z', at: SUITE.halfX, inward: -1, end: SUITE.halfZ, gaps: [] },
  } as const;
  if (side === 'west') return [];
  const { along, at, inward, end, gaps: cut } = runs[side];
  return ART.rainbow.flatMap((colour, index) => {
    const bottom = index === 0 ? 0.43 : 0.39 + index * 0.42;
    const top = index === ART.rainbow.length - 1 ? 2.87 : 0.81 + index * 0.42;
    // From the wall's middle to the stripe's face, and along it to the faces of the walls it meets.
    return wallRun({ along, at: at + (inward * SUITE_RAINBOW_FACE) / 2, half: SUITE_RAINBOW_FACE / 2, from: WALL_HALF_DEPTH - end, to: end - WALL_HALF_DEPTH, gaps: cut, bottom, top, colour });
  });
}

/** How far the suite's stripes' faces stand off the walls' centre lines: the wall's half-thickness and 0.21 m. Her wardrobe's back is 4 cm in front (`SUITE_WARDROBE.backZ`). */
const SUITE_RAINBOW_FACE = 0.46;
