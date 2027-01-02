import { Group, MathUtils, Object3D, Vector3 } from 'three';
import { CIRCULAR_PARK_AREA, PARK_BOUNDARY } from '../../world/boundary';
import { ART } from '../../art/style/artPalette';
import { PALETTE } from '../../core/palette';
import { isChristmas } from '../../core/season';
import { CHILD_FOOTPRINT, KID_HEAD_HEIGHT, KID_SKIN_TONES } from '../../art/models/kid';
import { CROWD_HAIR_STYLES, type HairStyle } from '../../art/models/hair';
import {
  BAG_COLOURS,
  OUTFIT_COLOURS,
  SHOE_COLOURS,
  crowdClothes,
  crowdHair,
} from '../../art/models/kidLooks';
import { CROWD_BACKPACK_KINDS, type BackpackKind } from '../../art/models/backpacks';
import type { CrowdClothes } from '../../art/models/shirts';
import { CROWD_SHOE_KINDS, type ShoeKind } from '../../art/models/shoes';
import { Rng, TAU } from '../../core/mathUtils';
import type { FrameContext, FramePlayer, GameSystem } from '../../core/types';
import type { IsoCamera } from '../../core/IsoCamera';
import type { Physics } from '../../physics/Physics';
import { CAMERA_FACING_YAW, CAMERA_PITCH_DEGREES, NPC_RADIUS, PARADE_MEMBER_RADIUS, PLAYER_RADIUS } from '../../core/constants';
import type { OnTheLine } from '../../world/train/ParkTrain';
import { trainService, type TrainPassenger } from '../../world/train/service';
import { terrainHeight } from '../../world/terrain';
import type { GroundSampler, Player } from '../Player';
import type { ParkPlayers } from '../../world/players';
import { CharacterModel } from '../CharacterModel';
import { ParadeMember } from '../parade/ParadeMember';
import { disposeTree } from '../../art/style/materials';
import { createHat, type PlainHatKind } from '../../art/models/hats';
import { shopItem } from '../../world/building/shops/catalogue';
import { gameStore } from '../../state';
import { isAlsoPlaying } from './namesPlaying';
import { NameLabel } from '../../ui/NameLabel';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { ManagedLabel } from '../../ui/LabelManager';
import { InstancedCrowd, type CrowdMember } from './InstancedCrowd';
import { BLUE_EYE_VARIANT, BROWN_EYE_VARIANT, EYE_VARIANT_COUNT, KidCrowd, type KidColours } from './kidCrowd';
import { NPC_WALK_SPEED, NpcCharacter } from './NpcCharacter';
import type { CharacterDriver } from './driver';
import { characterModelAvatar, type NpcAvatar } from './npcAvatar';
import { WaypointDriver, type Waypoint } from './waypointDriver';
import { PoiGraph } from './poiGraph';
import { JourneyPlanner } from './journey';
import type { RouteScheduler } from '../../world/routeScheduler';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { castleAttractions, gardenAttractions, outdoorAttraction, type Attraction } from './attractions';
import type { RouteConnector } from '../../world/NavGrid';
import type { ShopStand } from '../../world/building/shops/Shops';
import { createPetBlob, PET_BODY_NODE, PET_HEAD_NODE } from './petBlob';
import { VISITORS_FLY_CEILING } from './together/flightPath';
import type { AirMap } from './together/airMap';
import { APART } from './together/outing';
import { Outings, type Outgoer } from './together/outings';
import { OpenSky } from './together/openSky';
import { WanderDriver, type ClimberBudget } from './wanderDriver';
import type { ActivityBudget } from './activities/activity';
import { MAX_CONCURRENT_BALL_PIT } from './activities/ballPitPlay';
import { MAX_IN_SNOWBALL_FIGHT } from './activities/snowballFight';
import { SPACE_CASTLE_MALL, SPACE_GARDEN, spaceAt, type SpaceId } from '../../world/spaces';
import { faceOnGround, upFor } from '../../world/up';
import { wayOffStage } from '../../world/petInvite/invites';
import { beginVisitors, tellVisitor } from '../../world/visitors';
import { CrowdBody } from './crowdBody';
// Chatting (see the additive block in wanderDriver.ts): the shared budget
// that caps how many children may be mid-chat at once, and the speed below
// which the player counts as "stood still" for that same block.
import { CHAT_GIVEUP_RADIUS, CHAT_STATIONARY_SPEED_EPS, type ChatBudget } from './chatActivity';
import { NpcSimLod, npcView, SIM_POSE, type NpcView } from './simLod';
import type { ClimbableTreeSeed } from '../../world/Scenery';

/**
 * Caps how many children climb trees across the whole park at once (see
 * `world/TreeClimbing.ts` and the climbing block in `wanderDriver.ts`). One
 * shared budget, handed to every driver, keeps a lucky run of coin flips from
 * putting half the crowd up in the branches at the same time.
 */
export const MAX_CONCURRENT_CLIMBERS = 3;

/**
 * How many children may be on the railway — riding or walking to a platform —
 * at once. Issue #350.
 *
 * The train had no cap at all, so every child rolled for it independently and
 * twenty of the twenty-four ended up at a station together. Four is the same
 * order as the climb's three and the paint stall's four: enough that the train
 * always has somebody on it and a child waiting on a platform has company,
 * never so many that the platform *is* the park.
 */
export const MAX_CONCURRENT_RIDERS = 4;

/**
 * **Children on the Sky Cruiser at once** — on its stairs, waiting on its deck
 * or riding. Six keeps two or three of its four cars carrying somebody while
 * its deck (room for four to wait) never fills up with the crowd.
 */
export const MAX_CONCURRENT_CRUISER_RIDERS = 6;
/** Children on each of the two big rides at once, on its stairs, waiting or riding: the rollercoaster has three trains to fill. */
export const MAX_CONCURRENT_THRILL_RIDERS = { fastCoaster: 8, logFlume: 6 } as const;

/**
 * How long a child stays in the castle when the player is not in there with
 * them — issue #362.
 *
 * Long enough to read as a visit rather than a bounce off the door, short
 * enough that the four indoor places keep turning over and the park does not
 * quietly lose four children for a session. Only ever used while the child is
 * a marker rather than an agent: with the player inside, they walk out on their
 * own like anybody else.
 */
const VISIT_MIN = 25;
const VISIT_MAX = 70;

/**
 * How many children may be mid-chat across the whole park at once (see the
 * chatting block in `wanderDriver.ts`) — the brief's "at most one or two",
 * so standing still reads as being noticed rather than being mobbed.
 */
export const MAX_CONCURRENT_CHATTERS = 2;

/**
 * The children who were already in the park when you arrived.
 *
 * A dozen of them, wandering the paths between the fountain, the ball pit, the
 * door of the big building and the plots where the rides are coming. Two have
 * brought a blob pet. They wave if you come near, and if you hop, the ones who
 * saw you hop back.
 *
 * The park was not *un*finished without them, but it was uninhabited, and an
 * empty park reads as a tech demo however much is in it. This is the cheapest
 * thing in the game per unit of "somewhere real".
 *
 * ### How it is put together
 *
 * Three pieces, each with its own file and none of them knowing much about the
 * others:
 *
 * - `kidCrowd.ts` **draws** them, by instancing a prototype of the same
 *   `createKid()` the player wears — about thirty draw calls for the whole
 *   crowd rather than thirty per child.
 * - `NpcCharacter` **moves** them, with the player's movement code and the
 *   player's collision world.
 * - `wanderDriver.ts` **decides** for them, and is the only part that has
 *   anything to say about behaviour.
 *
 * Swapping the third for a driver fed from the network turns these into remote
 * players without touching the other two. That is the whole reason for the
 * split — see `driver.ts`.
 *
 * ### Cost
 *
 * Every child is instanced and every child shares one toon material, so adding
 * the thirteenth costs nothing but a matrix. A child the camera cannot see is
 * steered every other frame and posed every fourth, on banked time
 * (`simLod.ts`). Nothing in the frame path allocates.
 */

/**
 * Children in the park — **derived from the park's actual area, not picked.**
 *
 * Twelve was the right number when the park was a 58 m circle. #115 then grew
 * it into a spline running out to 101 m: **21,136 m² against that circle's
 * 10,568 — exactly twice the ground, and still twelve children on it.** Jim,
 * 7 August 2026: *"we have a bigger park now so it should handle more NPCs
 * anyway"*.
 *
 * So what is authored here is the **density** the park was tuned at, and the
 * count follows the boundary. Change the park's shape again and the crowd comes
 * with it, instead of this constant quietly going stale a second time.
 *
 * Cost is not the constraint (see this file's header): every child is instanced
 * and shares one toon material, so *"adding the thirteenth costs nothing but a
 * matrix"*. Children the camera cannot see are simulated in fewer, longer
 * steps (`simLod.ts`).
 */
const NPC_DENSITY_PER_SQUARE_METRE = 12 / CIRCULAR_PARK_AREA;
export const NPC_COUNT = Math.round(NPC_DENSITY_PER_SQUARE_METRE * PARK_BOUNDARY.area);

/** …and two of them brought something. */
const PET_COUNT = 2;

/** Fixed seed: the same children, in the same clothes, on every reload. */
const NPC_SEED = 20260726;

/**
 * One child in this many uses a wheelchair. Every tenth slot, so a park of any
 * size has its share, rather than a coin flip that could hand a small park none.
 */
const WHEELCHAIR_EVERY = 10;

/**
 * How many of the park's children wear a jet pack and fly about instead of
 * walking (Jim, 30 Dec 2026: *"like about 5%"*), and at least how many: two, so
 * there is always somebody to fly with, however small the crowd.
 */
const JETPACK_SHARE = 0.05;
const FEWEST_JETPACKS = 2;
/** How far in front of her `/jetpacks` and `/together` put two of them, metres. */
const SHOWN_FROM = 4.5;
/** …and how far round them she is from the camera's side, radians. */
const SHOWN_ROUND = Math.PI + 0.7;

/**
 * **A child's personal space**: closer than this and two children step aside
 * from each other ({@link NpcSystem}'s `stepAside`).
 *
 * **A whole child wide, measured off the model** — not `NPC_RADIUS * 2`, which
 * is what this was, and which is 1.0 m. `NPC_RADIUS` is the radius a child is
 * resolved against *walls* with, and 0.5 m is right for that: it is roughly the
 * girth of the torso, and a narrow collision circle is what lets two children
 * pass on a path. It is nowhere near the radius a child *looks* like. A chibi
 * rig is almost entirely head — {@link CHILD_FOOTPRINT} is 1.8 m — so children
 * separated to exactly 1.0 m are standing with their skulls half a metre inside
 * one another, everywhere in the park, all the time.
 *
 * Found while fixing the cat bus, where Jim could see it happening to eleven
 * children at once; but it was never a bus bug, and raising it here fixes the
 * same overlap wherever two children happen to meet.
 */
export const SEPARATION = CHILD_FOOTPRINT;

/**
 * Closer than this to the player and a child steps aside from her (design
 * feedback #31d — "player↔NPC collision"). Exactly the same combined-radii
 * idea as {@link SEPARATION}, just with the player's own girth on one side
 * instead of a second child's.
 *
 * **Exported** for the library's story time (#718): its children's routes to
 * the rug and their cushions are laid out to keep this far from the cushions
 * the player is offered, and asserted against it at load. A copied 1.6 would
 * be the number the next retune forgets.
 */
export const PLAYER_SEPARATION = CHILD_FOOTPRINT / 2 + PLAYER_RADIUS;

/**
 * Closer to the player than this, a child is stepped every frame whether the
 * camera sees her or not — she may be about to notice the player, wave, copy
 * a hop, walk up for a chat or be walked into, and all of that is the
 * player's business the moment she turns round.
 *
 * Asked of the chat's own give-up radius, the widest reach any reaction to
 * the player has, with a couple of metres over so a child is back at full
 * rate before she is inside it.
 */
const EVERY_FRAME_NEAR_PLAYER = CHAT_GIVEUP_RADIUS + 2;

/** `/spawn?meet=`: how far in front of her the child is put, metres, and how long they wait there. */
const MEET_DISTANCE = 3;
const MEET_SECONDS = 30;

/** How far behind its child a pet trails, in metres. */
const PET_TRAIL = 1.15;

/**
 * **A blob pet's body**, metres: round its belly, as tall as its ears. Solid
 * like everybody — the player bumps into it, and it walks round things.
 */
const PET_BODY = { radius: 0.3, height: 0.75 } as const;

/** The fastest a blob pet scampers to catch up, metres a second. */
const PET_TOP_SPEED = 6;

/**
 * Further than this from where it should be, metres, and a pet is put down
 * beside its child instead of walking: it was left behind somewhere it cannot
 * walk back from (its child got off a ride, or out of a tree).
 */
const PET_LEASH = 8;

/**
 * **Stepping aside**: how fast a child walks out of somebody's personal space,
 * metres a second for each metre of it they are inside, and the fastest it
 * gets. The top is what the crowd's old push-apart moved two children at (the
 * collision world's 3 m/s escort).
 */
const ASIDE_RATE = 10;
const ASIDE_MOST = 3;

/**
 * How much faster a free child steps aside from somebody who cannot step
 * aside in return — a seated or scripted child, one holding her place, one
 * on the train. One mover doing the whole job alone may do it faster, not
 * just more: measured on the cat bus arrival (issue #269 QA), at the ordinary
 * rate a released child still closed on a scripted one, because its own
 * wander target kept steering it back onto the same crossing.
 */
const FIXED_ASIDE_MOST = ASIDE_MOST * 2.4;

/**
 * One above the other by more than this, metres along up, and two people are
 * not in each other's way — a child on a bench, a guest on the hotel landing
 * and one walking under it.
 */
const ASIDE_HEIGHT_GAP = 0.5;

/** How much of a visitor's speed is this frame's own. */
const VISITOR_EASE = 0.2;

const _asideUp = /* @__PURE__ */ new Vector3();
const _offStage = /* @__PURE__ */ new Vector3();

/** How far `b` is above `a`, along the up at `a`. */
function riseFrom(a: Readonly<Vector3>, b: Readonly<Vector3>): number {
  const up = upFor(a.x, a.y, a.z, _asideUp);
  // flat-ok: one component of the 3-D offset, dotted with the local up
  return (b.x - a.x) * up.x + (b.y - a.y) * up.y + (b.z - a.z) * up.z;
}

/**
 * A cute, curated, deliberately international cast — the family asked for
 * name labels, so the children needed names. No duplicates within one park:
 * `pickNames` below draws from this pool without replacement.
 *
 * Every {@link PINNED_KIDS} name is reserved out of the general draw — see
 * `pickNames`.
 */
const KID_NAMES: readonly string[] = [
  'Ethan',
  'Amara',
  'Bodhi',
  'Cleo',
  'Dara',
  'Elowen',
  'Finn',
  'Gaia',
  'Hana',
  'Iris',
  'Jasper',
  'Kiko',
  'Luca',
  'Mira',
  'Noor',
  'Ola',
  'Priya',
  'Quinn',
  'Rosa',
  'Sana',
  'Theo',
  'Uma',
  'Vera',
  'Wren',
  'Yara',
  'Zara',
  'Aiko',
  'Hugo',
  'Ines',
  'Milo',
];

/**
 * A child whose look is pinned rather than rolled — a family request, one
 * per name. Everything left `undefined` still rolls normally (pace, spawn
 * spot, backpack/shoe *kind* are never pinned today), same as Ethan always
 * worked before this became a list.
 *
 * `hat`/`petItemId`/a `hairStyle` outside {@link CROWD_HAIR_STYLES} all cost
 * more than the shared instanced crowd can give a member — see
 * `needsIndividualModel` — so a pinned kid asking for any of those is built
 * as a one-off {@link CharacterModel} instead of an instanced `KidAvatar`.
 * That is a real, individually-rendered character exactly like the player,
 * not a new rendering path: it already has a working `hatAnchor`, and
 * already drives the simulated ponytail, because `CharacterModel` always
 * did.
 */
/** One child playing, as the crowd sees her this frame: see `NpcSystem.noticed`. */
interface Noticed {
  /** Her feet: her own vector, read live. */
  position: Readonly<Vector3>;
  /** Where they were last frame. */
  readonly last: Vector3;
  hopped: boolean;
  /** Seconds she has stood still: see `CHAT_STATIONARY_SPEED_EPS`. */
  stationaryFor: number;
  wearingHat: boolean;
  /** She is behind a booth's curtain (`Player.away`): nobody out here sees her, and where she stood is only ground. */
  away: boolean;
}

/** Nobody to notice: every child playing is behind a curtain. As far off as one indoors is. */
const NOBODY: Noticed = { position: /* @__PURE__ */ new Vector3(1e5, 0, 1e5), last: /* @__PURE__ */ new Vector3(), hopped: false, stationaryFor: 0, wearingHat: false, away: true };

interface PinnedKidSpec {
  readonly name: string;
  readonly hair?: number;
  readonly skin?: number;
  readonly hairStyle?: HairStyle;
  readonly outfit?: number;
  readonly shoe?: number;
  readonly bag?: number;
  /** Crowd-only: the shirt, with this child's own name on the back of a football one. Plain without. */
  readonly clothes?: Omit<CrowdClothes, 'name'>;
  /** Crowd-only: which pair of shoes. */
  readonly shoes?: ShoeKind;
  /** How tall, as a share of the model's own height. */
  readonly scale?: number;
  /** Crowd-only: which baked face variant to use. See {@link BLUE_EYE_VARIANT}. */
  readonly eyeVariant?: number;
  /** Individual-model-only: a literal eye colour. Defaults to `ART.kidEye`. */
  readonly eyeColour?: number;
  /** A hat, worn permanently — see `art/models/hats.ts`'s `HatKind`. */
  readonly hat?: PlainHatKind;
  /** A shop item id (`world/building/shops/catalogue.ts`) that trails this
   *  kid specifically, driven the same way the parade follows the player —
   *  see `buildPinnedPet`. */
  readonly petItemId?: string;
}

/** Family request (26 July): always a blonde, blue-eyed boy named Ethan. */
const ETHAN: PinnedKidSpec = {
  name: 'Ethan',
  hair: ART.kidHairBlonde,
  // 'Fair' (`KID_SKIN_TONES[1]`) — the game's long-standing default light
  // tone, pinned alongside his hair and eyes (1 August).
  skin: ART.kidSkin,
  hairStyle: 'short',
  eyeVariant: BLUE_EYE_VARIANT,
};

/** Eleri's own pinned look: brown hair worn long, RiPika's hat and pet, pink dress and shoes. */
const ELERI: PinnedKidSpec = {
  name: 'Eleri',
  hair: PALETTE.hair,
  hairStyle: 'long',
  // `PALETTE.outfit` is already the game's own pink, so "pink dress" needs no
  // colour of its own — the crowd's one garment silhouette already reads as
  // a dress. `ART.heartPink` for the shoes rather than the same pink twice.
  outfit: PALETTE.outfit,
  shoe: ART.heartPink,
  hat: 'ripikaHat',
  petItemId: 'pet.ripika',
  // No eye override: the crowd's own default variant (0) already bakes
  // `ART.kidEye`, a warm violet — exactly what nobody asked her to have but
  // everyone else in the park already wears by default.
};

/** Rumi's own pinned look: purple hair in a simulated swishy ponytail, all black, purple eyes. */
const RUMI: PinnedKidSpec = {
  name: 'Rumi',
  hair: ART.miniLilac,
  hairStyle: 'longPonytail',
  // 'Honey' (`KID_SKIN_TONES[2]`).
  skin: 0xf0b787,
  // `PALETTE.ink` rather than a literal black — ART_DIRECTION's rule of
  // thumb is "never pure black" (see `artPalette.ts`'s own header), and ink
  // is the darkest tone already in the palette.
  outfit: PALETTE.ink,
  shoe: PALETTE.ink,
  bag: PALETTE.ink,
  // No eye override, same reasoning as Eleri's: the default bake is already
  // violet/purple (`ART.kidEye`).
};

/**
 * Eli (Jim, 29 December 2026): brown hair, light skin and the red-and-white
 * football kit. Everything that shows is said here, nothing rolled, because
 * the slot, and so its rolls, moves when the player has a pinned child's name.
 */
const ELI: PinnedKidSpec = {
  name: 'Eli',
  hair: PALETTE.hair,
  hairStyle: 'short',
  // 'Fair' (`KID_SKIN_TONES[1]`).
  skin: ART.kidSkin,
  eyeVariant: BROWN_EYE_VARIANT,
  clothes: { shirt: 'football', kit: 'redWhite', number: 7, skirt: null },
  outfit: ART.kitRed,
  shoe: PALETTE.shoe,
  shoes: 'plain',
  scale: 0.96,
};

/**
 * The whole pinned cast. Order does not matter — see `pinnedSlots` below,
 * which assigns fixed slot indices at construction time, not here — but
 * names must never repeat, including against {@link KID_NAMES}'s general
 * pool: `pickNames` filters every one of these out before drawing.
 */
const PINNED_KIDS: readonly PinnedKidSpec[] = [ETHAN, ELERI, RUMI, ELI];

/**
 * Whether a pinned kid's look exceeds what the shared instanced crowd can
 * give one member: a hat (no crowd member has an attachable hatAnchor — see
 * `npcAvatar.ts`), a pet of their own (the crowd's pet blob is one shared
 * shape for everyone), or the floor-length simulated ponytail (deliberately
 * excluded from `CROWD_HAIR_STYLES` — see `art/models/hair.ts` — because
 * simulating it for the whole crowd would cost every background child eight
 * more draw calls and a physics chain nobody would ever look at).
 *
 * `true` means this one is built as a one-off {@link CharacterModel} instead
 * — see `NpcSystem.buildIndividualAvatar`.
 */
function needsIndividualModel(pinned: PinnedKidSpec): boolean {
  return (
    pinned.hat != null ||
    pinned.petItemId != null ||
    (pinned.hairStyle != null && !CROWD_HAIR_STYLES.includes(pinned.hairStyle))
  );
}

/** Softer and quieter than the player's pink label, so Eleri still stands out. */
const NPC_LABEL_ACCENT = PALETTE.markerSky;
/** A touch smaller than the player's label — see `NameLabel`'s `sizeScale`. */
const NPC_LABEL_SCALE = 0.82;
/** How high above a child's own height their label floats. */
const LABEL_HEIGHT_OFFSET = 0.34;
/**
 * Only the nearest handful of labels show at once — a dozen name pills is
 * clutter. Exported for the same reason as {@link LABEL_MAX_DISTANCE}: so a
 * check can tell a pill that is legitimately down (out of the cap) from one
 * that is stuck down, without keeping its own copy of the number.
 */
export const VISIBLE_LABEL_CAP = 10;

/** A speech bubble floats a little higher than the name pill it shares a head with. */
const BUBBLE_HEIGHT_OFFSET = LABEL_HEIGHT_OFFSET + 0.62;

/**
 * Colour choices — now in `art/models/kidLooks.ts`, so the cat bus's journey
 * can dress its passengers out of the same tin without importing this file.
 * `NpcSystem` reads `PARK_BOUNDARY` at module scope, and the journey has to be
 * on screen *before* the park is solved. See that file for the full reasoning.
 */

/**
 * Somebody who lives in a space that is not the park.
 *
 * The generalisation Jim asked for after playing the hotel: *"even other
 * children can be walked through even though in the park NPCs are solid —
 * they should be the same code."* They are now literally the same code. A
 * resident is an ordinary {@link NpcCharacter} in the ordinary
 * `this.characters` array, so it gets — without a line of its own —
 * `NpcCharacter`'s movement and walk cycle, the shared physics world, the
 * shared ground sampler (`groundNear`), {@link NpcSystem.separate}'s
 * child↔child push-apart and {@link NpcSystem.separateFromPlayer}'s
 * player↔child one. The hotel's own bespoke movement layer is gone: there is
 * nothing left for it to disagree with the park about.
 *
 * What is *not* shared is the decision layer, which is exactly the seam
 * `driver.ts` exists to cut along: a resident is driven by a
 * {@link WaypointDriver} round a circuit inside its own room rather than by a
 * `WanderDriver` round the park's `PoiGraph`. A room is not a graph — see that
 * file's header.
 *
 * ### Who builds what
 *
 * The space owns the *look and the geography*: it builds the model, parents it
 * into its own root (so the body is shown and hidden with the space, and
 * disposed with it), and works out where standing about is sensible. This
 * system owns the *body and the physics*. That is why `avatar` arrives already
 * built and already parented — `NpcSystem` never touches a resident's scene
 * graph, and could not sensibly decide which of four hotel rooms one belongs
 * to.
 *
 * ### What a resident deliberately does not get
 *
 * A name pill and a speech bubble. Both are park furniture — the pill is
 * capped to the ten nearest and the bubble is driven by the chat activity,
 * neither of which a room with three people in it wants. The parallel `labels`
 * and `bubbles` arrays simply run out, and the frame path already skips a
 * character with no entry in them.
 */
export interface ResidentSpec {
  readonly name: string;
  /**
   * The body, already built **and already added to its own space's root**.
   * Anything that satisfies `NpcAvatar` will do: `npcAvatar.ts`'s
   * `characterModelAvatar` for a child, its `creatureAvatar` for a pet.
   */
  readonly avatar: NpcAvatar;
  /** The circuit, in world metres. The body starts on the first one. */
  readonly waypoints: readonly Waypoint[];
  /** This resident's own seeded stream, so reloading gives the same stroll. */
  readonly seed: number;
  /** Fraction of the house walking pace. See {@link WaypointOptions.pace}. */
  readonly pace?: number;
  /**
   * Height of the floor these waypoints are on. Defaults to 0.
   *
   * The space has to say, because nothing else can: `NpcCharacter` starts
   * everybody at `terrainHeight`, which is the park's own hills and knows
   * nothing about a floor plate six hundred metres away — and the ground sampler
   * (`groundNear`) only offers a floor within a step *up* of where you ask from, so a
   * body that starts far below its own floor is told it has none and falls
   * for ever. See `NpcCharacter.settle`.
   */
  readonly floorY?: number;
  /**
   * The resident's own decision layer, built from its own seeded stream —
   * omitted, it strolls {@link waypoints} on a `WaypointDriver`, which is what
   * every hotel guest does.
   *
   * For a space whose residents do more than stroll: the library's children
   * (#718) stroll an aisle **and** answer story time's summons to the rug, so
   * the library hands in a driver that owns both (`LibraryKidDriver`). Handed
   * the same `Rng` the default driver would have been, at the same point in
   * the stream, so a resident's facing and walk phase — drawn after it — come
   * from the same place either way.
   */
  readonly driver?: (rng: Rng) => CharacterDriver;
}

/** A pet, and the child it belongs to. */
interface Pet {
  readonly owner: NpcCharacter;
  readonly root: Object3D;
  readonly body: Object3D;
  readonly head: Object3D;
  readonly member: CrowdMember;
  /** Its solid body, walked through the world as a child's is. */
  readonly solid: CrowdBody;
  /** Where it stands: its body's feet, or where it is held while its child is. */
  readonly position: Vector3;
  facing: number;
  bounce: number;
}

const HEAD_AT = /* @__PURE__ */ new Vector3();

export class NpcSystem implements GameSystem {
  readonly name = 'npcs';
  readonly group = new Group();

  private readonly kids: KidCrowd;
  private readonly pets: InstancedCrowd;
  private readonly graph: PoiGraph;
  /**
   * Where the children go and how they get there — issue #350.
   *
   * Shared by every child: it owns one `NavGrid` per space and the per-frame
   * budget that stops a cohort of simultaneous arrivals planning at once.
   */
  private readonly planner: JourneyPlanner;
  private readonly characters: NpcCharacter[] = [];
  /** The first of {@link characters}: the park's own crowd, without the rooms' residents. */
  private readonly crowdChildren: NpcCharacter[] = [];
  private readonly petList: Pet[] = [];
  /** One-off `CharacterModel`s built by `buildIndividualAvatar` — disposed by hand in `dispose()`,
   *  since they are real scene objects rather than members of `this.kids`' instanced batch. */
  private readonly individualModels: CharacterModel[] = [];
  /** A named pet trailing a specific pinned kid — see `buildPinnedPet`/`updatePinnedPets`. */
  private readonly pinnedPets: { readonly member: ParadeMember; readonly owner: NpcCharacter }[] = [];
  private readonly labels: NameLabel[] = [];
  /** Parallel to `characters` — kept as the concrete class (rather than the
   *  narrower `CharacterDriver`) purely to read `chatBubbleText` back out; see
   *  the chatting block in `wanderDriver.ts`. */
  private readonly wanderDrivers: WanderDriver[] = [];
  /** Parallel to `characters`. Most sit empty (`setText(null)` is a no-op) —
   *  only the one or two children mid-chat ever have anything to show. */
  private readonly bubbles: SpeechBubble[] = [];
  private readonly chatBudget: ChatBudget = { active: 0, max: MAX_CONCURRENT_CHATTERS };
  private readonly lastPlayerPosition = new Vector3();
  /** Scratch distance-to-camera per character, reused every frame — see `updateLabels`. */
  private labelDistances: Float32Array;
  /** What residents added after construction are built against — see {@link addResidents}. */
  private readonly residentPhysics: Physics;
  /** Character indices, kept sorted nearest-first every frame. */
  private readonly labelOrder: number[] = [];
  private readonly playerPosition = new Vector3();
  /**
   * Which NPCs are somewhere the player is not — issue #362.
   *
   * Jim: *"if they have entered the big building, we don't simulate inside
   * rooms the player isn't in, we just mark which NPCs are in there."* This is
   * the mark. A character in here is **present but not stepped**: their body
   * stays exactly where it stood, and nothing about them is simulated until the
   * player walks into the space they are in.
   *
   * Rebuilt every frame from `spaceAt`, never bookkept, for the reason
   * `budget.ts`'s header gives about slots that leak: a flag set on entering a
   * space and cleared on leaving it has as many ways to go wrong as there are
   * ways out, and there are several. A set recomputed from where the characters
   * actually are cannot disagree with where they actually are.
   *
   * Deliberately **not** castle-specific. The ticket was prompted by the
   * castle, but the words are general and so is the problem: the seven hotel
   * residents live 600–1100 m away in three more spaces and were being
   * simulated for the whole session, which is the larger and more permanent
   * instance of exactly this.
   */
  private readonly elsewhere = new Set<NpcCharacter>();
  /** How long each child of the crowd has stood on the railway — see {@link offTheLine}. */
  private readonly onLineFor = new Map<NpcCharacter, number>();
  /** Who was marked on the *previous* frame — see the guard in
   *  {@link markWhoIsElsewhere}, which needs a transition, not a state. */
  private readonly wasElsewhere = new Set<NpcCharacter>();
  /**
   * How much longer each marked-indoors child stays in there — issue #362.
   *
   * The one number a frozen child keeps, and the thing that stops the mark
   * being a black hole. A marked child is not simulated, so they cannot *walk*
   * out; without this, four children would step into the castle, freeze, and
   * `MAX_INSIDE` would hold the door shut for the rest of the session while the
   * park slowly drained.
   *
   * Not a simulation and not a route: one countdown, then they are put back
   * outside the front door — the same spot `leaveInterior` puts the player, so
   * they emerge where somebody leaving the castle emerges.
   *
   * Keyed on the character and **deleted whenever they are not marked indoors**,
   * so it self-heals rather than needing an exit to remember to clear it.
   * Hotel residents never get an entry: they *live* in their rooms, and being
   * marked present indefinitely is the correct behaviour for them.
   */
  private readonly visitRemaining = new Map<NpcCharacter, number>();
  /**
   * **The spaces the park's crowd lives in**: the garden, and every space an
   * attraction it may choose stands in — today the castle's mall, whose shops
   * the children go to (#350). Asked of the attractions themselves, so a space
   * the crowd starts visiting tomorrow is one of these without anybody being
   * told. See {@link crowdLiveAt}.
   */
  private readonly crowdSpaces: ReadonlySet<SpaceId>;
  /** {@link crowdLiveAt} for this frame's player, set at the top of {@link update}: with two players, for either. */
  private crowdLive = true;
  /**
   * Every local player this frame (`FrameContext.players`), or null with one:
   * the crowd lives, is stepped and stays unfrozen for any of them. Every use
   * is an index loop from 1, player one being {@link playerPosition}.
   */
  private players: readonly FramePlayer[] | null = null;
  /**
   * Who is stepped this frame, and with how much time — simulation LOD, step
   * 11 of docs/perf/FRAME-DROPS-2026-11.md. See `simLod.ts`. Public so
   * `check:npc-sim-lod` and the perf harness can read its counts and switch it
   * off for a like-for-like run.
   */
  readonly simLod = new NpcSimLod();
  /**
   * What the camera sees — `simLod.ts`'s `npcView`, which `Game.render` keeps
   * current, unless somebody (a check) hands in its own.
   */
  view: NpcView = npcView;
  /** Parallel to `characters`: 1 for a child whose instance matrices are left as they were this frame. */
  private commitSkipped: Uint8Array = new Uint8Array(0);
  /**
   * Set by `attachPlayer`, once the player exists — `null` for the handful of
   * frames before `World.attachPlayer` runs. Needed (rather than just the
   * position `FrameContext` already hands every system) because whether a
   * child steps aside for her depends on what she is doing: riding, or
   * standing still.
   */
  private player: Player | null = null;
  /** Every child playing, player one first ({@link attachPlayers}). Null until the park has been told who is playing. */
  private everyPlayer: ParkPlayers | null = null;
  /**
   * **What the crowd knows of each child playing this frame**, player one
   * first: where she is, whether she has just hopped, how long she has stood
   * still and whether she has a hat on. Each child of the crowd is told of the
   * one nearest her ({@link noticedBy}), so she waves at, copies, chats to and
   * gives way to whichever of them is there. One entry with one player.
   */
  private readonly noticed: Noticed[] = [{ position: this.playerPosition, last: this.lastPlayerPosition, hopped: false, stationaryFor: 0, wearingHat: false, away: false }];

  /** Who is going about with whom, on foot and by jet pack. */
  readonly outings: Outings;

  private readonly camera: IsoCamera;
  private readonly arrivingByBus: number;

  constructor(
    physics: Physics,
    camera: IsoCamera,
    groundSampler: GroundSampler | null = null,
    // Trees big enough to climb — threaded down into every child's wander
    // driver so it can decide, on its own, whether one is worth stopping at.
    // Empty by default so nothing here breaks if a caller has none to offer.
    climbableTrees: readonly ClimbableTreeSeed[] = [],
    /**
     * How many of these children ride in on the cat bus.
     *
     * **They are park NPCs from birth, not passengers converted into NPCs
     * afterwards** — Jim's ruling, and the code leaves no alternative anyway:
     * `KidCrowd` sizes a fixed-capacity `InstancedMesh` from `NPC_COUNT` and
     * `InstancedCrowd.spawn()` throws the moment it is exhausted, so eleven
     * children joining *later* is not a thing this system can do.
     *
     * So the arrival does not add anybody. It borrows the first
     * {@link arrivingByBus} of the park's own cast for the first fifteen
     * seconds of their lives. `NPC_COUNT` is unchanged and unchangeable by
     * this: eleven of the twenty-four simply start the game sitting down.
     */
    arrivingByBus: number = 0,
    // The people who live somewhere that is not the park — the hotel's guests,
    // today. See {@link ResidentSpec}. Built last of all, below, and on their
    // own seeded streams, so hosting them cannot shift a single roll the park's
    // own twelve children make.
    residents: readonly ResidentSpec[] = [],
    /**
     * The declared ways between levels — `LevelConnectors`, the same
     * closure `Game.ts` hands the player's own `NavGrid`. A child walking to
     * the Hat Shop on deck 2 climbs the lobby stair to get there, so their
     * lattice needs the connectors as much as the player's does.
     */
    connectors: () => readonly RouteConnector[] = () => [],
    /**
     * The castle's shops, as destinations — `Shops.stands`, which already
     * carries a title and a world x/z/y at the spot in front of each counter.
     * Jim asked for these by name: "This can include things inside the castle."
     */
    shopStands: readonly ShopStand[] = [],
  ) {
    this.camera = camera;
    this.arrivingByBus = arrivingByBus;
    this.group.name = 'npcs';

    const rng = new Rng(NPC_SEED);
    // A separate stream for names, so shuffling the cast never shifts which
    // colours/hairstyles/paces the seeded `rng` above hands to which slot.
    const nameRng = new Rng(NPC_SEED + 424242);
    // And another for the bags. Bag *colour* has always come off the main
    // stream (`pickColours`), so the shape has to come from somewhere else or
    // every child in the park would be handed somebody else's hair, pace and
    // spot on the path the day this feature landed — the same reason the names
    // above have their own stream.
    const bagRng = new Rng(NPC_SEED + 90210);
    // And another for the shoes, same reasoning, own salt so it cannot
    // collide with the bags' (90210) or the names' (424242).
    const shoeRng = new Rng(NPC_SEED + 24680);
    // And which children use a wheelchair (Jim, 19 Dec 2026: *"some NPCs
    // should be wheelchair users"*): one in every {@link WHEELCHAIR_EVERY},
    // evenly through the slots, starting where this stream says. Its own
    // stream for the same reason as the bags', so it reshuffles nobody else.
    const chairOffset = new Rng(NPC_SEED + 13579).int(0, WHEELCHAIR_EVERY - 1);
    // Who wears a jet pack, by slot: nobody who comes on the bus, whose pack
    // would burn through its seat, nor anybody pinned, in a wheelchair, or
    // with a pet to leave behind. Its own stream again.
    const flyers = pickFlyers(new Rng(NPC_SEED + 51966), (i) => i >= Math.max(arrivingByBus, PINNED_KIDS.length) && (i + chairOffset) % WHEELCHAIR_EVERY !== 0 && !petOwnerSlots().includes(i));

    // If the player named themselves after one of the pinned cast, that one
    // is not in the park — a family request (Jim, 4 August): "if the player
    // makes their name any of the canned names, that NPC isn't in the game."
    // The slot itself is not dropped, so the park still has `NPC_COUNT`
    // children: it just rolls a normal random kid instead, same as if this
    // pinned kid had never existed. Read once, at construction, rather than
    // subscribed to — a save's cast is fixed the moment the park is built,
    // same as everyone else's colours and hairstyle.
    const playerName = gameStore.get().player.name;
    // Either child's name, with two playing (`namesPlaying.ts`).
    const activePinned = PINNED_KIDS.filter((pinned) => pinned.name !== playerName && !isAlsoPlaying(pinned.name));
    // Fixed slot indices, assigned in list order — deterministic for a given
    // player name, which is all "fixed" needs to mean here. A pinned kid
    // dropping out for a name collision shifts the ones after it down by one
    // rather than leaving a gap, so the park never spawns fewer than
    // `NPC_COUNT` children over a collision.
    const pinnedSlots = new Map<number, PinnedKidSpec>();
    activePinned.forEach((pinned, index) => pinnedSlots.set(index, pinned));

    const otherNames = pickNames(nameRng, NPC_COUNT - activePinned.length);
    let nameCursor = 0;

    // The park has hills and a railway bridge, so an attraction's height is
    // sampled rather than assumed — see `attractions.ts`. Falls back to a flat
    // park when there is no sampler, which is only the case in a test harness
    // that never built a building.
    const sample: GroundSampler = groundSampler ?? (() => 0);
    const attractions: Attraction[] = [
      ...gardenAttractions(sample),
      ...castleAttractions(shopStands),
    ];
    this.crowdSpaces = new Set([SPACE_GARDEN, ...attractions.map((attraction) => attraction.space)]);
    this.planner = new JourneyPlanner(physics, sample, connectors, attractions);
    // The waypoints stand on, and are classified by, the very grid the
    // children route on — one instrument for "can a child get there"
    // (the Architect's ruling, 6 Sep 2026; see poiGraph.ts's header). So the
    // planner comes first and the graph asks it for the garden's grid.
    const gardenGrid = this.planner.grid(SPACE_GARDEN);
    if (!gardenGrid) throw new Error('NpcSystem: the garden has no NavGrid to stand waypoints on');
    this.graph = new PoiGraph({ grid: gardenGrid, sample: this.planner.groundSampler, saved: true });

    this.kids = new KidCrowd(NPC_COUNT, { wheelchairs: true, jetpacks: true });
    this.group.add(this.kids.crowd.group);

    const spawnNodes = this.graph.spawnNodes();
    const climberBudget: ClimberBudget = { active: 0, max: MAX_CONCURRENT_CLIMBERS };
    const riderBudget: ActivityBudget = { active: 0, max: MAX_CONCURRENT_RIDERS };
    const cruiserBudget: ActivityBudget = { active: 0, max: MAX_CONCURRENT_CRUISER_RIDERS };
    const thrillBudgets = {
      fastCoaster: { active: 0, max: MAX_CONCURRENT_THRILL_RIDERS.fastCoaster },
      logFlume: { active: 0, max: MAX_CONCURRENT_THRILL_RIDERS.logFlume },
    };
    const ballPitBudget: ActivityBudget = { active: 0, max: MAX_CONCURRENT_BALL_PIT };
    const snowballBudget: ActivityBudget = { active: 0, max: MAX_IN_SNOWBALL_FIGHT };

    const outgoers: Outgoer[] = [];

    for (let i = 0; i < NPC_COUNT; i += 1) {
      const node = spawnNodes[Math.floor((i / NPC_COUNT) * spawnNodes.length)];
      if (!node) break;

      // A pinned kid (Ethan, say) is a family request: always present,
      // always looking the way they were asked to. Every `rng` call below
      // still fires in the same order for every slot regardless — only the
      // results for a pinned slot are overridden — so adding or removing one
      // never reshuffles anyone else's look.
      const pinned = pinnedSlots.get(i);
      const name = pinned ? pinned.name : (otherNames[nameCursor++] ?? 'Friend');

      const rolledColours = pickColours(rng, i);
      const colours: KidColours = pinned
        ? {
            skin: pinned.skin ?? rolledColours.skin,
            hair: pinned.hair ?? rolledColours.hair,
            outfit: pinned.outfit ?? rolledColours.outfit,
            shoe: pinned.shoe ?? rolledColours.shoe,
            bag: pinned.bag ?? rolledColours.bag,
            ...(pinned.clothes ? { clothes: { ...pinned.clothes, name } } : {}),
          }
        : { ...rolledColours, clothes: crowdClothes(i, name) };

      // One `next()` off the stream, exactly as the `chance(0.35)` short-hair
      // coin flip this replaced took — so widening the crowd from two
      // hairstyles to eight changes what each child *wears* without reshuffling
      // any of their other rolls, and a pinned kid stays where they are.
      const styleRoll = CROWD_HAIR_STYLES[rng.int(0, CROWD_HAIR_STYLES.length - 1)] ?? 'bunches';
      const hairStyle: HairStyle = pinned?.hairStyle ?? styleRoll;

      // A pinned kid's eyes, if given, are a crowd face *variant* — everyone
      // else rolls across the crowd's whole eye-colour range (see
      // `kidCrowd.ts`'s `EYE_VARIANT_COUNT`), same spirit as the skin/hair/
      // outfit rolls above. Only read for a crowd-rendered pinned kid — an
      // individually-modelled one uses `pinned.eyeColour` directly instead,
      // see `buildIndividualAvatar`.
      const eyeVariant = pinned?.eyeVariant ?? rng.int(0, EYE_VARIANT_COUNT - 1);

      const backpack =
        CROWD_BACKPACK_KINDS[bagRng.int(0, CROWD_BACKPACK_KINDS.length - 1)] ?? 'satchel';
      const rolledShoes = CROWD_SHOE_KINDS[shoeRng.int(0, CROWD_SHOE_KINDS.length - 1)] ?? 'plain';
      const shoes = pinned?.shoes ?? rolledShoes;
      const rolledScale = rng.range(0.86, 1.04);
      const scale = pinned?.scale ?? rolledScale;

      // A pinned kid is somebody the family asked for, as they asked: never
      // handed a chair nobody asked for.
      const wheelchair = !pinned && (i + chairOffset) % WHEELCHAIR_EVERY === 0;

      const avatar: NpcAvatar =
        pinned && needsIndividualModel(pinned)
          ? this.buildIndividualAvatar(pinned, colours, hairStyle, scale, backpack, shoes)
          : this.kids.spawn(colours, hairStyle, scale, eyeVariant, backpack, shoes, wheelchair, flyers.has(i));
      // Forces the face variant to match immediately — otherwise a
      // child whose expression never transitions away from the default
      // 'neutral' would never call `setExpression` and a pinned kid's eyes
      // would show the crowd's normal (un-pinned) colour until the first
      // blink. Harmless on an individually-modelled avatar, which already
      // baked its own eye colour in at construction.
      avatar.setExpression('neutral');

      const driver = new WanderDriver({
        graph: this.graph,
        planner: this.planner,
        rng: new Rng(NPC_SEED + i * 977),
        startNode: node.index,
        pace: rng.range(0.85, 1.12),
        climbableTrees,
        climberBudget,
        riderBudget,
        cruiserBudget,
        thrillBudgets,
        wheelchair,
        jetpack: flyers.has(i),
        chatBudget: this.chatBudget,
        ballPitBudget,
        snowballBudget,
        arrivesByBus: i < this.arrivingByBus,
      });
      this.wanderDrivers.push(driver);

      const character = new NpcCharacter(
        avatar,
        driver,
        physics,
        node.x + rng.range(-0.8, 0.8),
        node.z + rng.range(-0.8, 0.8),
        rng.range(-Math.PI, Math.PI),
        name,
      );
      character.setWalkPhase(rng.range(0, TAU));
      this.characters.push(character);
      this.crowdChildren.push(character);
      outgoers.push(this.outgoer(character, driver, flyers.has(i)));

      if (pinned?.petItemId) {
        const pet = this.buildPinnedPet(pinned.petItemId, pinned.name);
        if (pet) {
          // Drop it right on its owner rather than letting it follow in from
          // wherever `ParadeMember`'s own construction left it — the same
          // "no chase-in on spawn" courtesy `placeAt` gives every parade
          // member that pops in already placed. Facing is re-derived the
          // moment it starts moving (`ParadeMember.update` turns to face
          // wherever it is actually heading), so `0` here is only ever seen
          // for the first still frame. Solid as everybody is, so it is put
          // down beside her rather than inside her.
          const radius = Math.max(pet.bodyRadius, PARADE_MEMBER_RADIUS);
          pet.embody(physics, { radius, height: Math.max(pet.height, 2 * radius) });
          pet.placeAt(character.position.x, character.position.y, character.position.z, 0);
          this.group.add(pet.root);
          this.pinnedPets.push({ member: pet, owner: character });
        }
      }

      // One item per child, shared by her pill and her bubble, so the label
      // manager shows one or the other over her head and never both (#486).
      const item = `npc:${name}`;
      const label = new NameLabel({ id: `npc-name:${name}`, item, kind: 'name' }, name, NPC_LABEL_ACCENT, NPC_LABEL_SCALE);
      label.sprite.position.set(
        character.position.x,
        character.position.y + avatar.height + LABEL_HEIGHT_OFFSET,
        character.position.z,
      );
      this.group.add(label.sprite);
      this.labels.push(label);
      this.labelOrder.push(i);

      const bubble = new SpeechBubble({ id: `npc-speech:${name}`, item, kind: 'speech' }, NPC_LABEL_ACCENT);
      bubble.anchorAt(
        character.position.x,
        character.position.y + avatar.height + BUBBLE_HEIGHT_OFFSET,
        character.position.z,
      );
      this.group.add(bubble.sprite);
      this.bubbles.push(bubble);
    }

    this.outings = new Outings({
      physics,
      boundary: PARK_BOUNDARY,
      planner: this.planner,
      grid: gardenGrid,
      rng: new Rng(NPC_SEED + 20262),
      ceiling: VISITORS_FLY_CEILING,
      children: outgoers,
      everybody: this.characters,
      player: (near) => this.playerInGarden(near),
      elsewhere: (child) => this.elsewhere.has(child) && !child.flying,
    });
    for (const one of outgoers) (one.character.driver as WanderDriver).onOutingOver = (outing) => this.outings.over(outing, one);

    // --- pets ----------------------------------------------------------------
    const petPrototype = createPetBlob();
    this.pets = new InstancedCrowd(petPrototype.root, PET_COUNT, {
      // Pets keep their own materials — there is only one kind of blob, so
      // there is nothing to repaint per instance.
      materialsFor: (source) => (Array.isArray(source.material) ? [] : [source.material]),
      castShadowFor: () => false,
      receiveShadow: false,
    });
    this.group.add(this.pets.group);

    for (let i = 0; i < PET_COUNT && i < this.characters.length; i += 1) {
      const owner = this.characters[petOwnerSlots()[i] ?? 0];
      if (!owner) continue;
      const member = this.pets.spawn();
      const root = member.root;
      const solid = new CrowdBody(physics, PET_BODY, `pet of ${owner.name}`);
      this.petList.push({
        owner,
        root,
        body: root.getObjectByName(PET_BODY_NODE) ?? root,
        head: root.getObjectByName(PET_HEAD_NODE) ?? root,
        member,
        solid,
        position: new Vector3().copy(solid.putDown(owner.position.x, owner.position.y, owner.position.z)),
        facing: 0,
        bounce: rng.range(0, TAU),
      });
    }

    // --- residents -----------------------------------------------------------
    // Deliberately after the pets: `petList` picks its owners by index into
    // `this.characters`, so appending anybody before that runs would hand the
    // park's two blob pets to two different children. Deliberately on their own
    // `Rng` per resident, never the park's `rng`, for the same reason — see
    // `ResidentSpec` and the seed-stream note in the constructor's signature.
    this.residentPhysics = physics;
    for (const spec of residents) this.addResident(spec);

    // Sized once everybody exists, residents included: `updateLabels` walks
    // `characters` and writes one distance per index, so a short array here
    // would silently stop measuring the last few.
    this.labelDistances = new Float32Array(this.characters.length);
    this.commitSkipped = new Uint8Array(this.characters.length);
  }

  /**
   * **Residents who arrive after the crowd was made** — the guests of an
   * interior fetched when she first walks in (the hotel's, `world/interiors.ts`).
   * Built exactly as the constructor builds its own residents, appended after
   * everybody, on their own seeded streams, so nobody already here changes.
   * Residents carry no name label, so the label arrays need nothing new; the
   * per-character scratch is resized.
   */
  addResidents(residents: readonly ResidentSpec[]): void {
    for (const spec of residents) this.addResident(spec);
    this.labelDistances = new Float32Array(this.characters.length);
  }

  private addResident(spec: ResidentSpec): void {
    const rng = new Rng(spec.seed);
    const start = spec.waypoints[0] ?? { x: 0, z: 0 };
    const character = new NpcCharacter(
      spec.avatar,
      spec.driver
        ? spec.driver(rng)
        : new WaypointDriver({
            rng,
            points: spec.waypoints,
            ...(spec.pace !== undefined ? { pace: spec.pace } : {}),
          }),
      this.residentPhysics,
      start.x,
      start.z,
      rng.range(-Math.PI, Math.PI),
      spec.name,
    );
    // The constructor could only guess with `terrainHeight`, which knows
    // nothing about a floor six hundred metres from the park — see
    // `NpcCharacter.settle` and `ResidentSpec.floorY`.
    character.settle(spec.floorY ?? 0);
    character.setWalkPhase(rng.range(0, TAU));
    spec.avatar.setExpression('neutral');
    this.characters.push(character);
  }

  /** The air over the finished park, for the ones with jet packs: until they have it, they walk. */
  openAir(air: AirMap): void {
    this.outings.air = air;
  }

  /** One child as {@link Outings} knows her. */
  private outgoer(character: NpcCharacter, driver: WanderDriver, jetpack: boolean): Outgoer {
    return {
      character,
      jetpack,
      free: () =>
        driver.free &&
        character.onOwnFeet &&
        !character.isAirborne &&
        !this.elsewhere.has(character) &&
        spaceAt(character.position.x, character.position.z) === SPACE_GARDEN,
      heading: () => driver.heading,
      aim: () => driver.aim,
      set: (outing) => driver.goOut(outing, character),
    };
  }

  /**
   * Gives the crowd the real player, once it exists — see `World.attachPlayer`
   * and the `player` field's own doc. Lets `update` have a child step aside
   * from the player (design feedback #31d).
   */
  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** The park's list of players: every one of them is stepped aside from, waved at, copied and chatted to. */
  attachPlayers(players: ParkPlayers): void {
    this.everyPlayer = players;
  }

  /**
   * Brings {@link noticed} up to this frame. Player one is what `FrameContext`
   * says of her, as ever; each child after her is read from her own body and
   * her own controls.
   */
  private noticeEverybody(context: FrameContext): void {
    const { dt } = context;
    const { noticed } = this;
    const first = noticed[0]!;
    first.hopped = context.input.justPressed('jump') || context.input.navigationHop;
    first.wearingHat = this.player?.wornHat != null;
    first.away = this.player?.away ?? false;
    const all = this.everyPlayer?.all;
    const count = all ? Math.max(1, all.length) : 1;
    for (let i = 1; i < count; i += 1) {
      const actor = all![i]!;
      let one = noticed[i];
      if (!one) {
        one = { position: actor.player.position, last: actor.player.position.clone(), hopped: false, stationaryFor: 0, wearingHat: false, away: false };
        noticed[i] = one;
      }
      // Her body can be another (`ParkPlayers.setFirst`): read each time.
      one.position = actor.player.position;
      const { controls } = actor;
      one.hopped = controls !== null && (controls.justPressed('jump') || controls.navigationHop);
      one.wearingHat = actor.player.wornHat != null;
      one.away = actor.player.away;
    }
    noticed.length = count;
    // Chatting (additive): how long each has stood still.
    for (let i = 0; i < count; i += 1) {
      const one = noticed[i]!;
      const speed = dt > 0 ? one.position.distanceTo(one.last) / dt : 0;
      one.stationaryFor = speed > CHAT_STATIONARY_SPEED_EPS ? 0 : one.stationaryFor + dt;
      one.last.copy(one.position);
    }
  }

  /** The feet of the player in the park nearest `near` (of player one, where nowhere is given), or null if none is out there. */
  private playerInGarden(near?: Readonly<Vector3>): Readonly<Vector3> | null {
    if (!this.player) return null;
    const { noticed } = this;
    let best: Readonly<Vector3> | null = null;
    let least = Infinity;
    for (let i = 0; i < noticed.length; i += 1) {
      const { position, away: inABooth } = noticed[i]!;
      if (inABooth || spaceAt(position.x, position.z) !== SPACE_GARDEN) continue;
      const away = near ? near.distanceToSquared(position) : i;
      if (away < least) {
        least = away;
        best = position;
      }
    }
    return best;
  }

  /** Whichever child playing is nearest `at`: the one a child of the crowd standing there notices. Player one, with one player. */
  private noticedBy(at: Readonly<Vector3>): Noticed {
    const { noticed } = this;
    let best = noticed[0]!;
    if (noticed.length === 1) return best;
    // A child in a booth is not where she stood to go in: nobody waves at, chats to or copies that spot.
    let least = best.away ? Infinity : at.distanceToSquared(best.position);
    if (best.away) best = NOBODY;
    for (let i = 1; i < noticed.length; i += 1) {
      if (noticed[i]!.away) continue;
      const away = at.distanceToSquared(noticed[i]!.position);
      if (away < least) {
        least = away;
        best = noticed[i]!;
      }
    }
    return best;
  }

  /**
   * The children themselves.
   *
   * Exposed for rides that carry a character rather than steer one: a driver
   * produces intent and has no business owning a position, so something that
   * physically moves a child — the park train's carriages — needs the bodies.
   * Read-only: nothing outside may add or remove one.
   */
  get riders(): readonly NpcCharacter[] {
    return this.characters;
  }

  /** Whoever this says is in the way, by where the middle of her head is, is not drawn: for a selfie, close among the others on a ride or with somebody walking by. `null`: everybody is. */
  makeRoom(inTheWay: ((head: Vector3) => boolean) | null): void {
    this.inTheWay = inTheWay;
  }

  private inTheWay: ((head: Vector3) => boolean) | null = null;

  /**
   * Every child in the crowd, for a system that wants to read or briefly take
   * over one of them — currently just `world/TreeClimbing.ts`, which reads
   * each one's driver to spot a climb in progress and pose it accordingly.
   */
  get all(): readonly NpcCharacter[] {
    return this.characters;
  }

  /**
   * **The park's own children**, wherever each of them is just now — in the
   * garden, in a shop, on a ride. Not the residents of a room, some of whom are
   * pets. For the park map, which shows each one's face.
   */
  get children(): readonly NpcCharacter[] {
    return this.crowdChildren;
  }

  /**
   * **`/spawn?meet=eli`**: that child of the crowd put down in front of
   * somebody standing at `at` and facing `facing`, turned to them, to wait
   * there {@link MEET_SECONDS}. Whether there is such a child.
   */
  bringToMeet(name: string, at: Readonly<Vector3>, facing: number): boolean {
    const index = this.crowdChildren.findIndex((child) => child.name.toLowerCase() === name.toLowerCase());
    const child = this.crowdChildren[index];
    if (!child) return false;
    const back = facing + Math.PI;
    child.stepThroughDoor(at.x + Math.sin(facing) * MEET_DISTANCE, at.y, at.z + Math.cos(facing) * MEET_DISTANCE, back);
    this.wanderDrivers[index]?.waitHere(MEET_SECONDS);
    return true;
  }

  /**
   * **`/jetpacks` and `/together`**: two of the children put down in front of
   * her in the open — two with jet packs, to go up, round the park and down
   * here again, or two without, to walk off somewhere side by side. `her` is
   * told where to stand and which way to look. Whether there was room.
   */
  showTogether(byAir: boolean, stand: (x: number, z: number, facing: number) => void): boolean {
    const { air, physics, grid, children } = this.outings;
    const two = children.filter((one) => one.jetpack === byAir && one.free()).slice(0, 2);
    const [first, other] = two;
    if (!air || !first || !other) return false;
    air.beginFrame(Infinity);
    const sky = new OpenSky(air, physics, grid, VISITORS_FLY_CEILING);
    const toX = Math.sin(CAMERA_FACING_YAW);
    const toZ = Math.cos(CAMERA_FACING_YAW);
    // Behind them from the camera, and to one side: they go up past her on the screen, and she hides neither.
    const herX = Math.sin(CAMERA_FACING_YAW + SHOWN_ROUND) * SHOWN_FROM;
    const herZ = Math.cos(CAMERA_FACING_YAW + SHOWN_ROUND) * SHOWN_FROM;
    const places = this.planner.destinationsIn(SPACE_GARDEN).filter((place) => place.space === SPACE_GARDEN);
    // Where the least stands between them and the camera, and her with them.
    let best: { readonly x: number; readonly z: number; readonly facingX: number; readonly facingZ: number; readonly near: Attraction } | null = null;
    let least = Infinity;
    for (const near of places) {
      for (const beyond of [0, 9, 18]) {
        sky.look(near.x, near.z, 2, CAMERA_FACING_YAW, beyond);
        while (sky.state === 'looking') sky.step();
        if (sky.state !== 'ready' || !physics.groundClear(sky.x + herX, sky.z + herZ, PLAYER_RADIUS, KID_HEIGHT)) continue;
        let hides = 0;
        for (let out = 0; out < 24; out += 2) hides = Math.max(hides, (air.topNear(sky.x + toX * out, sky.z + toZ * out, 1) ?? 0) - Math.max(0, out - SHOWN_FROM) * Math.tan((CAMERA_PITCH_DEGREES * Math.PI) / 180));
        if (hides >= least) continue;
        least = hides;
        best = { x: sky.x, z: sky.z, facingX: sky.facingX, facingZ: sky.facingZ, near };
      }
    }
    if (!best) return false;
    const { x, z, facingX, facingZ, near } = best;
    stand(x + herX, z + herZ, CAMERA_FACING_YAW + SHOWN_ROUND + Math.PI);
    for (const [i, one] of two.entries()) {
      const side = APART * (i - 0.5);
      const atX = x + facingZ * side;
      const atZ = z - facingX * side;
      one.character.setDown(atX, terrainHeight(atX, atZ), atZ);
    }
    const goal = byAir ? outdoorAttraction('jetpack:sky', x, z, terrainHeight(x, z)) : places.find((to) => to !== near && !this.outings.nearerOnFoot(first.character.position, to));
    if (!goal) return false;
    this.outings.begin(two, goal, byAir, byAir);
    return true;
  }

  /**
   * **Every child of the crowd who could be standing on the railway**, for the
   * train to stop for (Jim, 19 Oct 2026: *"make the train stop if anyone is in
   * front of it"* — `ParkTrain.keepClearOf`): each at its feet, with its
   * body's radius. Not one the train is carrying: a rider is on the line by
   * being on the train.
   */
  *onTheLine(): Iterable<OnTheLine> {
    for (const character of this.characters) {
      if (onTheTrain(character) || character.flying) continue;
      yield { x: character.position.x, y: character.position.y, z: character.position.z, radius: NPC_RADIUS };
    }
  }

  /**
   * Plan the children's routes through `routes` — a slice a frame, under the
   * game's route budget, rather than each in one go inside its child's frame
   * (step 1b of the 120 fps plan; see `journey.ts`). `Game` calls this once;
   * a harness that never does keeps planning synchronously, as before.
   */
  useRouteScheduler(routes: RouteScheduler): void {
    this.planner.useScheduler(routes);
  }

  /**
   * **Is the park's crowd living, while she stands at `(x, z)`?** Yes in the
   * garden and in every other space the crowd goes to ({@link crowdSpaces}:
   * the castle's mall); no in a room the crowd never visits — the hotel, the
   * library, the Reptile House, the castle's great hall and roof.
   *
   * There, nothing of the crowd can be seen (the park is out of the graph,
   * `World.parkDrawn`) and nothing of it can come in, so its children stand
   * exactly where they were — marked {@link elsewhere}, like a room's
   * residents when she is not in their room — until she is back in a space it
   * lives in, and then carry on from where they stood (120 fps plan, step 3).
   * The train goes still with them (`World.update`), so nobody is carried by
   * a carriage nothing else of them is following, and nobody queues for one.
   *
   * The mall is the reason this is not simply "is she in the garden": its
   * shoppers come in from the garden, and a garden held still while she shops
   * would empty the mall in a minute.
   */
  crowdLiveAt(x: number, z: number): boolean {
    return this.crowdSpaces.has(spaceAt(x, z));
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;
    if (dt <= 0) return;

    const players = (this.players = context.players ?? null);
    this.crowdLive = this.crowdLiveAt(context.playerPosition.x, context.playerPosition.z);
    if (players) for (let i = 1; i < players.length && !this.crowdLive; i += 1) this.crowdLive = this.crowdLiveAt(players[i]!.position.x, players[i]!.position.z);
    this.simLod.beginFrame();
    this.view.tick();
    this.playerPosition.copy(context.playerPosition);

    // Hand out this frame's route-planning budget before anybody is stepped.
    // Twenty-four children arriving in the same second would otherwise run
    // twenty-four A* searches in one frame; two of them do, and the rest ask
    // again next frame while standing still looking at what they walked to.
    this.planner.beginFrame();
    this.stepChildrenThroughDoors();
    this.markWhoIsElsewhere();
    this.updateIndoorVisits(dt);
    this.stepAside();
    this.tellVisitors(dt);
    if (this.crowdLive) this.outings.update(dt);

    // A player's hop is the cue for the giggle-hop; how long she has stood
    // still, and whether she has a hat on, are for chatting. Worked out once a
    // frame here for each child playing, rather than in every driver, and
    // handed down through `NpcCharacter.update`: each child of the crowd is
    // told of whichever player is nearest her. See
    // `DriverContext.playerStationaryFor`/`playerWearingHat` in `driver.ts`.
    this.noticeEverybody(context);

    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      if (!character) continue;

      // Somewhere the player is not: marked present, not simulated (#362).
      // Left exactly where they stood, so walking in on them shows them where
      // they were rather than teleporting or popping them into place.
      if (this.elsewhere.has(character)) {
        // Deliberately not lived, so not banked either — and not committed:
        // she has not moved, so what is in the crowd's buffer is where she
        // stands. Committing her anyway re-packed the whole crowd every frame
        // for children nobody could see.
        this.simLod.forget(i);
        this.commitSkipped[i] = 1;
        continue;
      }

      // A child nobody can see steers every other frame and is posed every
      // fourth, with the time in between banked and handed to her next step
      // whole (`simLod.ts`). Everybody else is stepped every frame.
      const her = this.noticedBy(character.position);
      const plan = this.simLod.plan(i, dt, her.hopped, this.steppedEveryFrame(character, i), this.undrawn(character));
      this.commitSkipped[i] = plan & SIM_POSE ? 0 : 1;
      if (plan === 0) continue;

      const charDt = this.simLod.stepDt;
      character.update(
        charDt,
        elapsed,
        her.position,
        this.simLod.stepHopped,
        her.stationaryFor,
        her.wearingHat,
        (plan & SIM_POSE) !== 0,
      );
      // Only an individually-modelled avatar has anything here — the
      // simulated ponytail's physics update, today. Must run after
      // `character.update` has posed this frame; see `NpcAvatar.tick`'s own
      // doc comment.
      character.avatar.tick?.(charDt);
    }

    this.offTheLine(dt);

    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      if (!character) continue;
      character.syncTransform();
      // A throttled child's matrices are uploaded on the frames she is posed
      // and left alone between them: she is off screen by more than
      // `SIM_LOD_VIEW_MARGIN`, and what is in the buffer is where she stood at
      // most three frames ago. `commit` is the walk of her whole skeleton, so
      // this is most of what not posing her saves.
      if (this.commitSkipped[i] === 1) continue;
      // Only set on an instanced `KidAvatar` — a one-off `CharacterModel`
      // avatar is a real scene object with no instance buffer to flush.
      const member = character.avatar.member;
      if (!member) continue;
      const { root } = member;
      const size = root.scale.y;
      if (this.inTheWay) {
        root.updateWorldMatrix(true, false);
        // A thousandth of her, not nothing: that has no way back for whoever asks where her hand is.
        if (this.inTheWay(HEAD_AT.set(0, KID_HEAD_HEIGHT, 0).applyMatrix4(root.matrixWorld))) root.scale.setScalar(size * 1e-3);
      }
      this.kids.crowd.commit(member);
      root.scale.setScalar(size);
    }
    this.kids.crowd.flush();

    this.updatePets(dt, elapsed);
    this.updatePinnedPets(dt, elapsed);
    // Neither decides what is drawn: both say what they want, and the park's
    // `LabelManager` picks one per child after every system has run — so the
    // order of these two no longer matters (it did, for #486; see
    // {@link updateLabels}).
    this.updateBubbles();
    this.updateLabels();
  }

  /** Whether she was left out of the last draw for being too small on the screen: the crowd's own verdict. */
  private undrawn(character: NpcCharacter): boolean {
    const member = character.avatar.member;
    return member !== undefined && this.view.known && this.kids.crowd.isTooSmall(member);
  }

  /**
   * **Whether child `index` must be stepped every frame** — the one place
   * that decides who simulation LOD may throttle. Anything a player can see,
   * touch or be part of says yes:
   *
   * - **somebody else is placing her**: a script (the cat bus), a tree climb,
   *   a seat or a hop onto one, the train carrying her or her waiting place on
   *   its platform. Those owners write her every frame and expect her own
   *   `update` to keep pace with them.
   * - **she is in the air** — a hop or a drop is integrated a frame at a time.
   *   Not by jet pack: that is steered, like a walk.
   * - **she is talking**, bubble up.
   * - **she is near the player** ({@link EVERY_FRAME_NEAR_PLAYER}), seen or not.
   * - **the camera sees her** big enough to be drawn (`core/tooSmall.ts`), or
   *   could see her shadow: `NpcView.onScreen`, the single owner of "on screen" for NPC simulation.
   *
   * Everybody else — a child walking a path on the far side of the park — is
   * throttled, on banked time.
   */
  private steppedEveryFrame(character: NpcCharacter, index: number): boolean {
    if (
      character.scripted ||
      character.climbing ||
      character.carried ||
      character.seated ||
      (character.isAirborne && !character.flying) ||
      character.holdsGround ||
      onTheTrain(character)
    ) {
      return true;
    }
    if (this.speechTextOf(index) !== null) return true;
    const at = character.position;
    if (at.distanceToSquared(this.playerPosition) < EVERY_FRAME_NEAR_PLAYER * EVERY_FRAME_NEAR_PLAYER) return true;
    // Near any other child, too.
    const { players } = this;
    if (players) for (let i = 1; i < players.length; i += 1) if (at.distanceToSquared(players[i]!.position) < EVERY_FRAME_NEAR_PLAYER * EVERY_FRAME_NEAR_PLAYER) return true;
    if (this.undrawn(character)) return false;
    const half = character.avatar.height / 2;
    return this.view.onScreen(at.x, at.y + half, at.z, half);
  }

  /**
   * Everything this system built. A **resident's** avatar is deliberately not
   * in here: its model was built by, parented into and is disposed with its
   * own space (see {@link ResidentSpec}), and disposing it from both places is
   * how a shared material gets freed out from under something still drawing it.
   */
  dispose(): void {
    this.kids.dispose();
    this.pets.dispose();
    for (const label of this.labels) label.dispose();
    for (const bubble of this.bubbles) bubble.dispose();
    for (const model of this.individualModels) {
      model.root.removeFromParent();
      disposeTree(model.root);
    }
    for (const pet of this.pinnedPets) pet.member.dispose();
    for (const pet of this.petList) pet.solid.dispose();
    for (const character of this.characters) character.dispose();
  }

  // ---------------------------------------------------------------- internals

  /** Where everybody told of last frame stood, and how fast they were going, by slot; the player last. */
  private readonly seen: { x: number; z: number; vx: number; vz: number }[] = [];

  /**
   * **Who is walking about, for whoever is planning a walk** (`visitors.ts`,
   * #1090). Not a child up a tree, on the train or somewhere the player is
   * not, nor the player riding: none of them is on a path to be passed.
   */
  private tellVisitors(dt: number): void {
    beginVisitors();
    const tell = (slot: number, at: Readonly<Vector3>, about: boolean): void => {
      let was = this.seen[slot];
      if (!was) {
        was = { x: at.x, z: at.z, vx: 0, vz: 0 };
        this.seen[slot] = was;
      }
      // Eased over a few frames: a child far off is stepped every other one.
      was.vx += ((at.x - was.x) / dt - was.vx) * VISITOR_EASE;
      was.vz += ((at.z - was.z) / dt - was.vz) * VISITOR_EASE;
      was.x = at.x;
      was.z = at.z;
      if (about) tellVisitor(at.x, at.y, at.z, was.vx, was.vz);
    };
    this.characters.forEach((character, i) => tell(i, character.position, !character.climbing && !character.flying && !this.elsewhere.has(character) && !onTheTrain(character)));
    tell(this.characters.length, this.playerPosition, this.player !== null && !this.player.riding && !this.player.away);
    // Every child after her, too: each is somebody on the path to be walked round.
    const all = this.everyPlayer?.all;
    if (all) for (let i = 1; i < all.length; i += 1) tell(this.characters.length + i, all[i]!.player.position, !all[i]!.player.riding && !all[i]!.player.away);
  }

  /**
   * **Everybody steps aside from whoever is in their personal space** —
   * children from each other ({@link SEPARATION}) and from the player
   * ({@link PLAYER_SEPARATION}). A walk, not a push: each child is handed a
   * velocity away from her neighbours (`NpcCharacter.aside`), added to the walk
   * her driver asks for this frame, and her body walks it through the world
   * like any other step. Bodies are solid and never overlap; this is the
   * personal space round them, which a chibi's head — {@link CHILD_FOOTPRINT}
   * wide — wants far more of than her body's radius.
   *
   * Asked before anybody moves, from where everybody stood after last frame,
   * and set afresh each frame, so a child stepped only every other frame
   * (`simLod.ts`) never adds two frames of it up.
   *
   * ## Who steps aside
   *
   * - **Two children**: both, half each.
   * - **One who cannot** — sitting on a cushion, held by a script (the cat bus),
   *   standing at her place to wait for the train (`holdsGround`), riding the
   *   train ({@link NpcCharacter.fixed}) — and one who can: the one who can
   *   takes the whole of it, faster ({@link FIXED_ASIDE_MOST}).
   * - **Two who cannot**: neither.
   * - **A child up a tree** is where the tree is, not somewhere she stands:
   *   nobody steps aside for her.
   * - **The player** steps aside for nobody: she walks where she is steered,
   *   and her body meets theirs as it meets any solid. A child steps aside from
   *   her — the whole of it — unless the child cannot (above). A child holding
   *   her place to wait for the train is the exception the other way: the
   *   walking player goes round her, but she steps aside for a player standing
   *   still or riding, who cannot go round anybody.
   * - **One above the other** ({@link ASIDE_HEIGHT_GAP}) are not in each
   *   other's way at all.
   */
  private stepAside(): void {
    const everybody = this.characters;
    for (const character of everybody) character.aside.set(0, 0, 0);
    this.offStage();
    const spaceSq = SEPARATION * SEPARATION;
    for (let a = 0; a < everybody.length; a += 1) {
      const first = everybody[a];
      if (!first || first.climbing || this.elsewhere.has(first)) continue;
      const firstFixed = first.fixed || onTheTrain(first);
      for (let b = a + 1; b < everybody.length; b += 1) {
        const second = everybody[b];
        if (!second || second.climbing || this.elsewhere.has(second)) continue;
        const secondFixed = second.fixed || onTheTrain(second);
        if (firstFixed && secondFixed) continue;
        const dx = second.position.x - first.position.x;
        const dz = second.position.z - first.position.z;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq >= spaceSq || distanceSq < 1e-8) continue;
        if (Math.abs(riseFrom(first.position, second.position)) > ASIDE_HEIGHT_GAP) continue;
        const distance = Math.sqrt(distanceSq);
        const inside = SEPARATION - distance;
        const nx = dx / distance;
        const nz = dz / distance;
        if (firstFixed) {
          const speed = Math.min(inside * ASIDE_RATE * 2, FIXED_ASIDE_MOST);
          second.aside.x += nx * speed;
          second.aside.z += nz * speed;
        } else if (secondFixed) {
          const speed = Math.min(inside * ASIDE_RATE * 2, FIXED_ASIDE_MOST);
          first.aside.x -= nx * speed;
          first.aside.z -= nz * speed;
        } else {
          const speed = Math.min(inside * ASIDE_RATE, ASIDE_MOST);
          // Walking at each other, each to her own right as well: straight back, both would only stop.
          const right = speed * this.closing(a, b, nx, nz);
          first.aside.x -= nx * speed + nz * right;
          first.aside.z -= nz * speed - nx * right;
          second.aside.x += nx * speed + nz * right;
          second.aside.z += nz * speed - nx * right;
        }
      }
    }

    const all = this.everyPlayer?.all;
    if (all && all.length > 0) for (let i = 0; i < all.length; i += 1) this.asideFrom(all[i]!.player);
    else if (this.player) this.asideFrom(this.player);

    // However many neighbours, never faster than the fastest step aside.
    for (const character of everybody) {
      const speed = Math.hypot(character.aside.x, character.aside.z);
      if (speed > FIXED_ASIDE_MOST) character.aside.multiplyScalar(FIXED_ASIDE_MOST / speed);
    }
  }

  /** Every child of the crowd in `player`'s personal space steps out of it: the whole of it, as {@link stepAside} says. */
  private asideFrom(player: Player): void {
    // In a booth: nobody is standing where she went in.
    if (player.away) return;
    const her = player.position;
    const herStill = player.riding || player.isStandingStill;
    for (const character of this.characters) {
      if (character.climbing || this.elsewhere.has(character) || onTheTrain(character)) continue;
      if (character.fixed && !(character.holdsGround && herStill)) continue;
      const dx = her.x - character.position.x;
      const dz = her.z - character.position.z;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq >= PLAYER_SEPARATION * PLAYER_SEPARATION || distanceSq < 1e-8) continue;
      if (Math.abs(riseFrom(character.position, her)) > ASIDE_HEIGHT_GAP) continue;
      const distance = Math.sqrt(distanceSq);
      const speed = Math.min((PLAYER_SEPARATION - distance) * ASIDE_RATE * 2, FIXED_ASIDE_MOST);
      character.aside.x -= (dx / distance) * speed;
      character.aside.z -= (dz / distance) * speed;
    }
  }

  /** How fast two children, by slot, are coming together along `(nx, nz)` from the first to the second: 1 is two walks. */
  private closing(first: number, second: number, nx: number, nz: number): number {
    const one = this.seen[first];
    const other = this.seen[second];
    if (!one || !other) return 0;
    return MathUtils.clamp(((one.vx - other.vx) * nx + (one.vz - other.vz) * nz) / (2 * NPC_WALK_SPEED), 0, 1);
  }

  /**
   * **A scene's own floor** (`Parade.keepOffStage`'s other half): while one is
   * set, a child on it walks off the nearest way, and one coming to it stops at
   * its edge. `null` when the scene is over.
   */
  keepOffStage(stage: { readonly points: readonly number[]; readonly radius: number } | null): void {
    this.stage = stage;
  }

  /** No child who could walk off it is on the scene's floor. */
  get stageClear(): boolean {
    return !this.stage || this.characters.every((c) => this.staysPut(c) || !this.onStage(c, 0));
  }

  /** Every child who will not be moved for anybody just now: a scene looks round them. */
  *standingStill(): Generator<{ readonly at: Readonly<Vector3>; readonly radius: number; readonly height: number }> {
    for (const character of this.characters) {
      if (this.elsewhere.has(character) || !this.staysPut(character)) continue;
      yield { at: character.position, radius: CHILD_FOOTPRINT / 2, height: character.avatar.height };
    }
  }

  private stage: { readonly points: readonly number[]; readonly radius: number } | null = null;

  private staysPut(character: NpcCharacter): boolean {
    return character.fixed || character.climbing || onTheTrain(character);
  }

  /** Whether they are within `more` of the scene's floor; {@link _offStage} is then the way off it, and how far. */
  private onStage(character: NpcCharacter, more: number): boolean {
    if (!this.stage || this.elsewhere.has(character)) return false;
    const { x, z } = character.position;
    return wayOffStage(this.stage, x, z, NPC_RADIUS + more, _offStage);
  }

  private offStage(): void {
    if (!this.stage) return;
    for (const character of this.characters) {
      if (this.staysPut(character) || !this.onStage(character, 0.5)) continue;
      const speed = Math.min(_offStage.y * ASIDE_RATE, FIXED_ASIDE_MOST * 0.6);
      character.aside.x += _offStage.x * speed;
      character.aside.z += _offStage.z * speed;
    }
  }

  /**
   * **A child of the crowd never stays on the railway.** None walks onto it
   * — no route crosses its corridor — but one can be pushed there: off a
   * platform's edge by a player running about on it, onto a track bed lower
   * than she can step back up from. The train stops for anybody on the line
   * ahead of it (`ParkTrain.wayAhead`), so a child left there would hold it
   * for ever. After {@link OFF_THE_LINE_SECONDS} there she is set down off it,
   * where the train says is clear (`TrainService.wayOff`).
   */
  private offTheLine(dt: number): void {
    const service = trainService();
    if (!service) return;
    for (const character of this.characters) {
      if (this.elsewhere.has(character) || onTheTrain(character) || character.climbing || character.flying || character.scripted || character.seated) {
        this.onLineFor.delete(character);
        continue;
      }
      const at = character.position;
      if (!service.downOnTheLine(at.x, at.y, at.z, NPC_RADIUS)) {
        this.onLineFor.delete(character);
        continue;
      }
      const since = (this.onLineFor.get(character) ?? 0) + dt;
      if (since < OFF_THE_LINE_SECONDS) {
        this.onLineFor.set(character, since);
        continue;
      }
      this.onLineFor.delete(character);
      const off = service.wayOff(at.x, at.z, NPC_RADIUS);
      // A declared jump (`NpcCharacter.setDown`), never a bare write to her
      // position: `check:jitter` knows it, and her own movement does not read
      // it back as speed.
      character.setDown(off.x, terrainHeight(off.x, off.z), off.z);
    }
  }

  /**
   * Trots each pet along behind its child, its body walked through the world
   * as a child's is: it bumps into things and goes round them.
   *
   * While its child is held by something else — up a tree, on the bus, on the
   * train, sat on a cushion — the pet is held too, out of the world, at its
   * place behind her (where it always was: a pet goes where its child goes).
   * Left further behind than {@link PET_LEASH} when its child is back on her
   * feet, it is put down beside her rather than walking.
   */
  private updatePets(dt: number, elapsed: number): void {
    for (const pet of this.petList) {
      // Still with her child, wherever that child is held still.
      if (this.elsewhere.has(pet.owner)) continue;
      const child = pet.owner;
      const owner = child.position;
      const facing = child.facingAngle;

      // Aim for a spot behind the child, in the direction they are facing.
      const targetX = owner.x - Math.sin(facing) * PET_TRAIL;
      const targetZ = owner.z - Math.cos(facing) * PET_TRAIL;

      const dx = targetX - pet.position.x;
      const dz = targetZ - pet.position.z;
      const distance = Math.hypot(dx, dz);

      const held = child.climbing || child.scripted || child.carried || child.seated || onTheTrain(child);
      if (held) {
        pet.solid.setEnabled(false);
        // Catch up quickly when left behind, dawdle when already there.
        const follow = Math.min(1, dt * (2.5 + distance * 3.5));
        pet.position.x += dx * follow;
        pet.position.z += dz * follow;
        pet.position.y = owner.y;
      } else if (!pet.solid.enabled || distance > PET_LEASH) {
        pet.solid.setEnabled(true);
        pet.position.copy(pet.solid.putDown(targetX, owner.y, targetZ));
      } else {
        // Catch up quickly when left behind, dawdle when already there —
        // which is exactly how a small animal on a lead behaves.
        const follow = Math.min(1, dt * (2.5 + distance * 3.5));
        let vx = (dx * follow) / dt;
        let vz = (dz * follow) / dt;
        const speed = Math.hypot(vx, vz);
        if (speed > PET_TOP_SPEED) {
          vx *= PET_TOP_SPEED / speed;
          vz *= PET_TOP_SPEED / speed;
        }
        pet.solid.walk(vx, vz, dt);
        pet.position.copy(pet.solid.feet);
      }

      if (distance > 0.12) pet.facing = Math.atan2(dx, dz);

      pet.root.position.copy(pet.position);
      faceOnGround(pet.root, pet.facing);

      // A blob does not walk, it boings. Faster when it is hurrying.
      pet.bounce += dt * (5 + Math.min(distance, 1.5) * 6);
      const hop = Math.abs(Math.sin(pet.bounce)) * Math.min(0.16, 0.05 + distance * 0.1);
      pet.body.position.y = hop;
      pet.body.scale.set(1 + hop * 0.5, 1 - hop * 0.8, 1 + hop * 0.5);
      pet.head.rotation.z = Math.sin(elapsed * 2.3 + pet.bounce * 0.2) * 0.1;

      this.pets.commit(pet.member);
    }
    this.pets.flush();
  }

  /**
   * Trots a pinned kid's own named pet along behind them — a `ParadeMember`
   * (`entities/parade/ParadeMember.ts`), same class the shop's toys already
   * use to follow the player, just fed a different target every frame. Its
   * own `update` handles the follow spring, the walk-cycle gait and the
   * expression; all this does is say where "behind its owner" currently is,
   * identical geometry to {@link updatePets}'s blob trail.
   */
  private updatePinnedPets(dt: number, elapsed: number): void {
    for (const { member, owner } of this.pinnedPets) {
      if (this.elsewhere.has(owner)) continue;
      const facing = owner.facingAngle;
      const targetX = owner.position.x - Math.sin(facing) * PET_TRAIL;
      const targetZ = owner.position.z - Math.cos(facing) * PET_TRAIL;
      member.target.set(targetX, owner.position.y, targetZ);
      // Left behind somewhere it cannot walk back from — its child got off
      // the bus, or the train — it is put down beside her.
      const at = member.root.position;
      if (Math.hypot(at.x - targetX, at.z - targetZ) > PET_LEASH) member.placeAt(targetX, owner.position.y, targetZ, facing);
      member.update(dt, elapsed);
    }
  }

  /**
   * Builds a pinned kid whose look exceeds the shared instanced crowd — see
   * `needsIndividualModel` — as a one-off {@link CharacterModel}: the exact
   * model the player wears, individually rendered rather than instanced, so
   * it already has a real `hatAnchor` a hat mesh can simply be parented to
   * and already drives the simulated ponytail through its own `update`.
   *
   * Added straight to `this.group` here, since (unlike a `KidCrowd` member)
   * it is a real scene-graph object rather than a proxy skeleton the crowd
   * uploads for it.
   */
  private buildIndividualAvatar(
    pinned: PinnedKidSpec,
    colours: KidColours,
    hairStyle: HairStyle,
    scale: number,
    backpack: BackpackKind,
    shoes: ShoeKind,
  ): NpcAvatar {
    const model = new CharacterModel(
      {
        skin: colours.skin,
        hair: colours.hair,
        outfit: colours.outfit,
        outfitArms: colours.outfit,
        shoe: colours.shoe,
      },
      {
        hairStyle,
        // `exactOptionalPropertyTypes`: an absent eye colour must be an
        // omitted key, never an explicit `undefined`, so this is spread
        // rather than written as a plain `eyeColour: pinned.eyeColour`.
        ...(pinned.eyeColour !== undefined ? { eyeColour: pinned.eyeColour } : {}),
        backpackKind: backpack,
        backpackColour: colours.bag,
        shoeKind: shoes,
      },
    );
    model.root.scale.setScalar(scale);
    this.group.add(model.root);
    this.individualModels.push(model);

    // In December she has a Santa hat on already, as every kid does (`createKid`).
    if (pinned.hat && !isChristmas()) {
      // The same attachment `entities/WornHat.ts` gives the player, minus
      // the reactive machinery: a pinned kid's hat is chosen once and never
      // taken off, so there is nothing to subscribe to.
      const hat = createHat(pinned.hat);
      model.hatAnchor.add(hat.root);
      model.setHatWorn(true);
    }

    // The mapping from "the player's own model" to "something `NpcCharacter`
    // can pose" lives in `npcAvatar.ts`, not here: the hotel's residents are
    // the same body built by the same factory, and two copies of it is the
    // repo's most-repeated bug.
    return characterModelAvatar(model);
  }

  /**
   * Builds the standalone creature that trails a pinned kid with a
   * `petItemId` — a `ParadeMember` wrapping the same shop item's model
   * (`world/building/shops/catalogue.ts`'s `shopItem`), the same class and
   * the same catalogue the parade already uses to follow the player. `null`
   * if the id is not a real catalogue entry, or is one whose model comes late:
   * a pinned kid's pet is one that is here from the start.
   */
  private buildPinnedPet(itemId: string, ownerName: string): ParadeMember | null {
    const item = shopItem(itemId);
    const model = item?.model();
    return item && model ? new ParadeMember(`pinned-pet:${ownerName}`, item, model) : null;
  }

  /**
   * What child `i` is saying this frame, or `null` if she is not talking.
   *
   * **The single owner of "is this child speaking".** It is what
   * {@link updateBubbles} draws. Her name pill does not read it: whether the
   * pill or the bubble is drawn over her head is the `LabelManager`'s one
   * decision (rule 1, one label per item), made from whether the bubble
   * *wants* to be drawn — so a bubble withheld for being off screen or too far
   * (#415) leaves her pill up rather than her head empty, the window #486's
   * second round measured at 96 frames when the pill was gated on this getter.
   *
   * The state itself lives further in still — `WanderDriver.chatBubbleText`
   * is a pure getter over `ChatToPlayer`'s state machine and `Journey`'s
   * announcement — so a child who is despawned, interrupted, or whose chat
   * simply times out stops "speaking" by the same route she started, and her
   * name comes back on the next frame with nothing to remember to undo.
   */
  private speechTextOf(index: number): string | null {
    return this.wanderDrivers[index]?.chatBubbleText ?? null;
  }

  /**
   * Floats each child's name pill above their head, screen-constant size —
   * the same {@link NameLabel} mechanism the player wears (design feedback:
   * "name labels, larger and screen-constant").
   *
   * Only the {@link VISIBLE_LABEL_CAP} nearest to what the camera is actually
   * looking at are shown; a park-full of pills on screen at once is clutter,
   * not charm. `labelOrder` is sorted in place every frame rather than
   * rebuilt, so this allocates nothing per frame beyond the sort itself.
   *
   * **A child with a speech bubble drawn over her head shows no name pill**
   * (issue #486, Jim: *"when children talk, the speech bubble overlaps the
   * name over their head - instead, hide their name while they are talking"*).
   * That used to be a gate here, on the bubble's `sprite.visible`, and it had
   * to run after {@link updateBubbles} to read this frame's flag. It is now the
   * label manager's rule 1 — pill and bubble share the item `npc:<name>`, and
   * speech outranks a name — so this method only says whether the pill would
   * like to be up, and the frame-order hazard is gone with the gate.
   *
   * A talking child still takes a {@link VISIBLE_LABEL_CAP} slot rather than
   * yielding it to the eleventh-nearest child, and that is deliberate: the cap
   * exists to bound how much floats over the crowd's heads at once, and she is
   * floating a bubble in that slot. Promoting somebody else would mean *more*
   * on screen while she talks, not the same.
   */
  private updateLabels(): void {
    const camera = this.camera;

    // Two players: the nearest few to each child's own camera have their names up, not only to player one's.
    const all = this.everyPlayer?.all;
    const others = all !== undefined && all.length > 1;
    if (others) {
      // Residents may have been added since.
      if (this.alsoNamed?.length !== this.characters.length) this.alsoNamed = new Float32Array(this.characters.length);
      const also = this.alsoNamed;
      also.fill(Infinity);
      for (let p = 1; p < all.length; p += 1) {
        const theirs = all[p]!.camera;
        if (!theirs) continue;
        this.rankNames(theirs.focusPoint);
        for (let rank = 0; rank < VISIBLE_LABEL_CAP && rank < this.labelOrder.length; rank += 1) {
          const i = this.labelOrder[rank]!;
          also[i] = Math.min(also[i]!, this.labelDistances[i] ?? Infinity);
        }
      }
    }
    this.rankNames(camera.focusPoint);

    for (let rank = 0; rank < this.labelOrder.length; rank += 1) {
      const i = this.labelOrder[rank];
      if (i === undefined) continue;
      const character = this.characters[i];
      const label = this.labels[i];
      if (!character || !label) continue;

      // Near another child's camera: as far off as she is from that one.
      if (others && this.alsoNamed![i]! < (this.labelDistances[i] ?? Infinity)) this.labelDistances[i] = this.alsoNamed![i]!;
      const named = rank < VISIBLE_LABEL_CAP || (others && this.alsoNamed![i]! < Infinity);
      // Too quick to read, up there: her name is over her again once she is down.
      if (!named || character.flying) {
        label.withhold();
        continue;
      }

      label.sprite.position.set(
        character.position.x,
        character.position.y + character.drawnTop + LABEL_HEIGHT_OFFSET,
        character.position.z,
      );
      label.updateScreenSize(camera.worldUnitsPerPixel, this.labelDistances[i] ?? 0);
    }
  }

  /** The camera of whichever child playing is nearest `at`, if she has one: null with nobody in a game's session. */
  private cameraNearest(at: Readonly<Vector3>): IsoCamera | null {
    const all = this.everyPlayer?.all;
    if (!all) return null;
    let best: IsoCamera | null = null;
    let least = Infinity;
    for (let i = 0; i < all.length; i += 1) {
      const theirs = all[i]!.camera;
      const away = at.distanceToSquared(all[i]!.player.position);
      if (theirs && away < least) {
        least = away;
        best = theirs;
      }
    }
    return best;
  }

  /** Every child of the crowd's distance from where a camera is looking, and {@link labelOrder} nearest first. */
  private rankNames(focus: Readonly<Vector3>): void {
    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      this.labelDistances[i] = character ? character.position.distanceTo(focus) : Infinity;
    }
    this.labelOrder.sort((a, b) => (this.labelDistances[a] ?? 0) - (this.labelDistances[b] ?? 0));
  }
  /** By slot: how far each child whose name another child's camera wants up is from it, or Infinity. Made with a second player. */
  private alsoNamed: Float32Array | null = null;

  /**
   * Floats a {@link SpeechBubble} over whichever child (or two) is mid-chat —
   * see the chatting block in `wanderDriver.ts`. Reads `chatBubbleText`
   * straight off each child's own `WanderDriver`, the same way `TreeClimbing`
   * reads `climbPhase`: the driver owns the state, this just draws it.
   *
   * No distance cap of its own beyond what `SpeechBubble.updateScreenSize`
   * already does — the shared chat budget already caps how many are ever
   * showing at once, so there is no clutter to guard against here.
   */
  /**
   * Carries out any door-step a driver has asked for, and recounts how many
   * children are inside the castle — issue #350.
   *
   * The driver decides *that* a child goes through a door; only this owns the
   * characters, so only this may move one. Same split as `TreeClimbing`, which
   * reads `climbPhase` off the driver and does the posing itself.
   *
   * The count is taken here, from where the children actually are, rather than
   * booked in and out. `budget.ts`'s header is about exactly this: a slot
   * released on only one of several exits leaks, and a leaked slot is
   * indistinguishable from the feature being off. A child leaves the castle by
   * walking out, by a journey timing out, or by any activity that rejoins them
   * — a number recomputed from the world cannot drift from it.
   */
  private stepChildrenThroughDoors(): void {
    let inside = 0;
    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      const driver = this.wanderDrivers[i];
      if (!character || !driver) continue;

      const portal = driver.portalRequest;
      if (portal) {
        character.stepThroughDoor(portal.farX, portal.farY, portal.farZ, portal.farFacing);
        driver.portalTaken();
      }

      // Counted by **presence or intent**: a child already indoors, or one who
      // has chosen a shop and is on their way to the door. Counting only those
      // actually inside let six of them arrive where the cap said four —
      // everybody who chose while the room was empty was already committed.
      const here = spaceAt(character.position.x, character.position.z) === SPACE_CASTLE_MALL;
      if (here || driver.destinationSpace === SPACE_CASTLE_MALL) inside += 1;
    }
    this.planner.setInsideCount(inside);
  }

  /**
   * Works out who is somewhere the player is not, and marks them.
   *
   * Two conditions, both needed:
   *
   * - **A different space from the player's**, derived with `spaceAt` — the
   *   same function `PoiNode.space`, the journey planner and the portals all
   *   use. One owner for "which place is this", so nothing can hold a second
   *   opinion.
   * - **Grounded.** A character still falling onto their own floor has not
   *   finished arriving, and freezing them mid-drop would leave them under it
   *   for ever. `check:hotel` fails anybody below `FLOOR_OF_THE_WORLD` and has
   *   fired before with all seven residents at −16.5 m. Today the hotel's
   *   floors are at y=0 and nobody ever falls, so this costs nothing; it is
   *   here because `ResidentSpec.floorY` exists precisely so a space can put
   *   its floor somewhere else, and its own comment warns that a body starting
   *   below its floor "falls for ever".
   */
  private markWhoIsElsewhere(): void {
    const playerSpace = spaceAt(this.playerPosition.x, this.playerPosition.z);
    const { players } = this;
    // Last frame's set, kept so "newly frozen" can actually be detected — see
    // the guard below. Swapped rather than allocated: this runs every frame.
    this.wasElsewhere.clear();
    for (const character of this.elsewhere) this.wasElsewhere.add(character);
    this.elsewhere.clear();
    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      if (!character) continue;
      const space = spaceAt(character.position.x, character.position.z);
      if (space === playerSpace) continue;
      // Nor where any other child is: a room is alive for whoever is in it.
      if (players !== null && inASpaceOf(players, space)) continue;
      // **The garden's children are frozen only while the crowd is not
      // living** ({@link crowdLiveAt}): while she is in a room the crowd never
      // visits. In the garden and the mall they live, as they always have.
      //
      // This used to be "interiors only, the park's crowd is never frozen",
      // for two reasons, and both have changed (120 fps plan, step 3):
      //
      // 1. "It buys nothing" — 0.147 ms a frame, measured before the park's
      //    other systems were. Measured again (13 Nov 2026, M4 Pro, the hotel
      //    lobby, seed 5): `NpcSystem.update` was 49 ms of every second spent
      //    on a crowd six hundred metres away, the largest single updater left
      //    running for a park nobody could see — and four times that on the
      //    plan's phone stand-in.
      // 2. The train: `ParkTrain.carryPassengers` writes a rider's position
      //    from outside this class, so a frozen child on a moving train would
      //    be carried with nothing else of her advancing. The train is now
      //    held still by exactly the same question (`World.update` asks
      //    `crowdLiveAt` for both), so a frozen rider sits in a carriage that
      //    is not moving either.
      //
      // Not a correctness fix, and freezing does not remove anybody from a
      // positional census: a marked child still stands where she stood.
      if (space === SPACE_GARDEN && this.crowdLive) continue;
      // On a ride she is in the air for as long as it holds her, and it holds
      // still while the park is not drawn: nothing will ever land her.
      // Up on a jet pack she holds still where she is, and flies on from there.
      if (character.isAirborne && !character.scripted && !character.flying) continue;
      // Newly frozen this frame: hand back anything shared before they stop
      // being stepped. A child frozen mid-chat would otherwise hold one of the
      // two chat slots for their whole visit, because the only release lives in
      // the `update` they no longer get.
      //
      // Tested against **last** frame's set, not `this.elsewhere` — that is
      // cleared at the top of this method, so `!this.elsewhere.has(...)` was
      // always true and the transition test was dead: 18,194 calls over 7,200
      // frames where a working guard gives single digits. Harmless only because
      // `BudgetSlot.release()` is idempotent, and it read as though it worked,
      // so the next non-idempotent thing added here would have run at 60 Hz.
      if (!this.wasElsewhere.has(character)) this.wanderDrivers[i]?.releaseForFreeze();
      this.elsewhere.add(character);
    }
  }

  /**
   * Counts down each marked-indoors child's visit and sends them home when it
   * ends. See {@link visitRemaining} for why this exists at all.
   *
   * Only park children (`WanderDriver`) are ever given a timer. A resident on a
   * `WaypointDriver` belongs to their room, so "still in there" is not a state
   * to recover from.
   */
  private updateIndoorVisits(dt: number): void {
    // While the crowd is held still, so are its visits: a shopper whose time
    // ran out would be put out on the castle's doorstep into a garden that is
    // not moving, and every one after her onto the same spot — a pile of
    // children waiting at the door for her to come back out.
    if (!this.crowdLive) return;
    const out = this.planner.portalToward(SPACE_CASTLE_MALL, SPACE_GARDEN);
    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      const driver = this.wanderDrivers[i];
      if (!character || !driver) continue;

      // Not marked-and-indoors: no visit to time. Covers the case that matters
      // most — the player walking in, which un-marks everybody in there and
      // hands them straight back to ordinary simulation, timer forgotten.
      const indoors = spaceAt(character.position.x, character.position.z) === SPACE_CASTLE_MALL;
      if (!indoors || !this.elsewhere.has(character)) {
        this.visitRemaining.delete(character);
        continue;
      }

      const left =
        (this.visitRemaining.get(character) ?? driver.rng.range(VISIT_MIN, VISIT_MAX)) - dt;
      if (left > 0) {
        this.visitRemaining.set(character, left);
        continue;
      }

      // Nothing to send them out through: keep the (expired) visit rather than
      // deleting it, so this is retried rather than silently restarting the
      // timer from full every frame.
      if (!out) continue;
      this.visitRemaining.delete(character);
      character.stepThroughDoor(out.farX, out.farY, out.farZ, out.farFacing);
      // `finishedIndoors` abandons the journey outright, which resets the plan
      // as `portalTaken` would and then some — so calling both was redundant.
      // They have finished with the shop they went in for, or they would turn
      // round on the doorstep and go back in for it.
      driver.finishedIndoors();
    }
  }

  /** Who is present-but-not-simulated right now. Read by `check:npc-presence`. */
  get markedElsewhere(): readonly NpcCharacter[] {
    return [...this.elsewhere];
  }

  /**
   * Is this child held still this frame ({@link elsewhere})? For a system
   * that poses children from outside this class — `TreeClimbing` — to leave a
   * held child exactly as still as this class does. No allocation.
   */
  isHeldStill(character: NpcCharacter): boolean {
    return this.elsewhere.has(character);
  }

  /** Every pill and bubble over the crowd, for `World` to register with the park's `LabelManager`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [...this.labels, ...this.bubbles];
  }

  /**
   * Every child paired with the bubble that is hers — read by
   * `check:speech-bubbles`, which asks whether a drawn bubble is over the child
   * it belongs to (issue #415: one was drawn 6.8 m away, over empty railway,
   * with its owner off the side of the screen).
   *
   * The pairing is `bubbles[i]` to `characters[i]` and lives nowhere else, so
   * a check that re-derived it by proximity — nearest child to each bubble —
   * could not tell a bubble over the wrong child from a bubble over the right
   * one. **Allocates, and is O(n²)** — the `labelOrder.indexOf` below is a
   * scan per child — so it is for a check stepping the park offline, **not for
   * the frame path**. It has no shipping consumer: grepped across `src/`,
   * `scripts/` and `test/`, `check:speech-bubbles` is the only caller, which
   * is what makes it a reasonable place to hand over a frame's working-out.
   * If the game ever wants this per frame, keep `labelOrder`'s inverse
   * alongside it rather than making this cheaper in place.
   *
   * Her name pill rides along in the same triple, by the same index, so
   * `check:speech-bubbles` can ask the one question issue #486 is about —
   * whether the two are ever drawn over each other — without pairing them up
   * again itself.
   *
   * `labelRank` and `labelDistance` are the two facts `updateLabels` has
   * already worked out this frame — how near the camera's focus she ranks, and
   * how far off it she is. They are here so a check can tell a pill that is
   * legitimately down (out of {@link VISIBLE_LABEL_CAP}, or past
   * {@link LABEL_MAX_DISTANCE}) from one that is **stuck** down, and tell it by
   * asking the system that decided rather than by sorting the crowd a second
   * time. A check that re-derived the ranking would be a second definition of
   * a rule this class owns, kept in step by hand — the fault CLAUDE.md names
   * most often, and not one worth introducing inside the check written to
   * prevent an instance of it.
   *
   * `speaking` is the same {@link speechTextOf} both the bubble and the pill
   * read. It is **not** for asking whether the pill obeys it — that question
   * has to be put to the two `sprite.visible` flags, or it is asking whether
   * one value equals itself. It is for classifying a frame: a child mid-word
   * whose bubble is too far away to draw is neither speaking-on-screen nor
   * silent, and only the driver can say which she is.
   */
  get speechBubbles(): readonly {
    readonly character: NpcCharacter;
    readonly bubble: SpeechBubble;
    readonly label: NameLabel;
    readonly labelRank: number;
    readonly labelDistance: number;
    readonly speaking: boolean;
  }[] {
    const pairs: {
      character: NpcCharacter;
      bubble: SpeechBubble;
      label: NameLabel;
      labelRank: number;
      labelDistance: number;
      speaking: boolean;
    }[] = [];
    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      const bubble = this.bubbles[i];
      const label = this.labels[i];
      if (!character || !bubble || !label) continue;
      pairs.push({
        character,
        bubble,
        label,
        labelRank: this.labelOrder.indexOf(i),
        labelDistance: this.labelDistances[i] ?? Infinity,
        speaking: this.speechTextOf(i) !== null,
      });
    }
    return pairs;
  }

  private updateBubbles(): void {
    const camera = this.camera;
    const all = this.everyPlayer?.all;

    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      const bubble = this.bubbles[i];
      if (!character || !bubble) continue;

      const text = this.speechTextOf(i);
      bubble.setText(text);
      bubble.anchorAt(
        character.position.x,
        character.position.y + character.drawnTop + BUBBLE_HEIGHT_OFFSET,
        character.position.z,
      );
      // Said to whichever child is nearest her: it is up where that child's own camera is looking. Sized
      // for hers, it is handed on as every label on the page is, as if for player one's (`hud/viewLabels.ts`).
      const hers = text !== null && all !== undefined && all.length > 1 ? this.cameraNearest(character.position) : null;
      if (!hers || hers === camera) bubble.updateScreenSize(camera);
      else {
        bubble.updateScreenSize(hers);
        bubble.sprite.scale.multiplyScalar(camera.worldUnitsPerPixel / hers.worldUnitsPerPixel);
      }
    }
  }
}

// ------------------------------------------------------------------ helpers

/**
 * Draws `count` names from {@link KID_NAMES} without replacement (and
 * without any {@link PINNED_KIDS} name, whether or not it is active this
 * park — a name reserved for the pinned cast is never handed to a random
 * kid instead) — so nobody in one park shares a name with anybody else.
 */
/** Whether any player after the first is in `space`. Player one is asked by her position. */
function inASpaceOf(players: readonly FramePlayer[], space: SpaceId): boolean {
  for (let i = 1; i < players.length; i += 1) if (players[i]!.space === space) return true;
  return false;
}

function pickNames(rng: Rng, count: number): string[] {
  const reserved = new Set(PINNED_KIDS.map((pinned) => pinned.name));
  const pool = KID_NAMES.filter((n) => !reserved.has(n));
  const picked: string[] = [];
  for (let i = 0; i < count && pool.length > 0; i += 1) {
    const index = Math.floor(rng.unit() * pool.length);
    const [name] = pool.splice(index, 1);
    if (name) picked.push(name);
  }
  return picked;
}

/** The slots of the crowd whose child has a pet blob: some way apart, so both are not in the same corner of the park. */
function petOwnerSlots(): readonly number[] {
  return Array.from({ length: PET_COUNT }, (_, i) => Math.floor((i * NPC_COUNT) / PET_COUNT));
}

/** Which slots wear a jet pack, of those who `may`. */
function pickFlyers(rng: Rng, may: (slot: number) => boolean): ReadonlySet<number> {
  const slots = Array.from({ length: NPC_COUNT }, (_, i) => i).filter(may);
  const flyers = new Set<number>();
  const many = Math.min(slots.length, Math.max(FEWEST_JETPACKS, Math.round(NPC_COUNT * JETPACK_SHARE)));
  while (flyers.size < many) flyers.add(rng.pick(slots));
  return flyers;
}

function pickColours(rng: Rng, index: number): KidColours {
  return {
    skin: rng.pick(KID_SKIN_TONES).colour,
    hair: crowdHair(index, rng.unit()),
    outfit: rng.pick(OUTFIT_COLOURS),
    shoe: rng.pick(SHOE_COLOURS),
    bag: rng.pick(BAG_COLOURS),
  };
}

/**
 * Is this child riding the train — in a seat it places her in every frame
 * (`ParkTrain.carryPassengers`)? The one owner of the question: the train is
 * told about every child but these ({@link NpcSystem.onTheLine}).
 */
export function onTheTrain(character: NpcCharacter): boolean {
  const seat = (character.driver as Partial<TrainPassenger>).trainSeat;
  return seat !== null && seat !== undefined;
}

/** How long a child of the crowd may stand on the railway before she is set down off it — see `NpcSystem.offTheLine`. */
const OFF_THE_LINE_SECONDS = 3;
