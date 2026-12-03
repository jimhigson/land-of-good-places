import { Group, Object3D, Vector3 } from 'three';
import { CIRCULAR_PARK_AREA, PARK_BOUNDARY } from '../../world/boundary';
import { ART } from '../../art/style/artPalette';
import { PALETTE } from '../../core/palette';
import { CHILD_FOOTPRINT, KID_SKIN_TONES } from '../../art/models/kid';
import { CROWD_HAIR_STYLES, type HairStyle } from '../../art/models/hair';
import {
  BAG_COLOURS,
  HAIR_COLOURS,
  OUTFIT_COLOURS,
  SHOE_COLOURS,
} from '../../art/models/kidLooks';
import { CROWD_BACKPACK_KINDS, type BackpackKind } from '../../art/models/backpacks';
import { CROWD_SHOE_KINDS, type ShoeKind } from '../../art/models/shoes';
import { Rng, TAU } from '../../core/mathUtils';
import type { FrameContext, GameSystem } from '../../core/types';
import type { IsoCamera } from '../../core/IsoCamera';
import { circleSeparation, MAX_DEPENETRATION_SPEED, separatedByHeight, type CollisionWorld } from '../../world/Collision';
import { NPC_RADIUS, PLAYER_RADIUS } from '../../core/constants';
import type { OnTheLine } from '../../world/train/ParkTrain';
import { trainService, type TrainPassenger } from '../../world/train/service';
import { terrainHeight } from '../../world/terrain';
import type { GroundSampler, Player } from '../Player';
import { CharacterModel } from '../CharacterModel';
import { ParadeMember } from '../parade/ParadeMember';
import { disposeTree } from '../../art/style/materials';
import { createHat, type HatKind } from '../../art/models/hats';
import { shopItem } from '../../world/building/shops/catalogue';
import { gameStore } from '../../state';
import { NameLabel } from '../../ui/NameLabel';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { ManagedLabel } from '../../ui/LabelManager';
import { InstancedCrowd, type CrowdMember } from './InstancedCrowd';
import { BLUE_EYE_VARIANT, EYE_VARIANT_COUNT, KidCrowd, type KidColours } from './kidCrowd';
import { NpcCharacter } from './NpcCharacter';
import type { CharacterDriver } from './driver';
import { characterModelAvatar, type NpcAvatar } from './npcAvatar';
import { WaypointDriver, type Waypoint } from './waypointDriver';
import { PoiGraph } from './poiGraph';
import { JourneyPlanner } from './journey';
import type { RouteScheduler } from '../../world/routeScheduler';
import { castleAttractions, gardenAttractions, type Attraction } from './attractions';
import type { LevelConnector } from '../../world/building/surfaces';
import type { ShopStand } from '../../world/building/shops/Shops';
import { createPetBlob, PET_BODY_NODE, PET_HEAD_NODE } from './petBlob';
import { WanderDriver, type ClimberBudget } from './wanderDriver';
import type { ActivityBudget } from './activities/activity';
import { SPACE_CASTLE_MALL, SPACE_GARDEN, spaceAt, type SpaceId } from '../../world/spaces';
import { faceOnGround } from '../../world/up';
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
 * Closer than this and two children push each other apart.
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
 * Closer than this and a child pushes gently apart from the player instead of
 * walking through them (design feedback #31d — "player↔NPC collision").
 * Exactly the same combined-radii idea as {@link SEPARATION}, just with the
 * player's own girth on one side instead of a second child's.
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

/** How far behind its child a pet trails, in metres. */
const PET_TRAIL = 1.15;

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
interface PinnedKidSpec {
  readonly name: string;
  readonly hair?: number;
  readonly skin?: number;
  readonly hairStyle?: HairStyle;
  readonly outfit?: number;
  readonly shoe?: number;
  readonly bag?: number;
  /** Crowd-only: which baked face variant to use. See {@link BLUE_EYE_VARIANT}. */
  readonly eyeVariant?: number;
  /** Individual-model-only: a literal eye colour. Defaults to `ART.kidEye`. */
  readonly eyeColour?: number;
  /** A hat, worn permanently — see `art/models/hats.ts`'s `HatKind`. */
  readonly hat?: HatKind;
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
 * The whole pinned cast. Order does not matter — see `pinnedSlots` below,
 * which assigns fixed slot indices at construction time, not here — but
 * names must never repeat, including against {@link KID_NAMES}'s general
 * pool: `pickNames` filters every one of these out before drawing.
 */
const PINNED_KIDS: readonly PinnedKidSpec[] = [ETHAN, ELERI, RUMI];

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
 * `NpcCharacter`'s movement and walk cycle, the shared `CollisionWorld`, the
 * shared `WalkSurfaces` ground sampler, {@link NpcSystem.separate}'s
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
   * nothing about a floor plate six hundred metres away — and `WalkSurfaces`
   * only offers a platform within a step *up* of where you ask from, so a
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
  /** Smoothed position, so it does not snap about behind its child. */
  readonly position: Vector3;
  facing: number;
  bounce: number;
}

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
  /** How long the player has been standing still — see `CHAT_STATIONARY_SPEED_EPS`. */
  private playerStationaryFor = 0;
  private readonly lastPlayerPosition = new Vector3();
  /** Scratch distance-to-camera per character, reused every frame — see `updateLabels`. */
  private labelDistances: Float32Array;
  /** What residents added after construction are built against — see {@link addResidents}. */
  private readonly residentCollision: CollisionWorld;
  private residentGround: GroundSampler | null;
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
  /** {@link crowdLiveAt} for this frame's player, set at the top of {@link update}. */
  private crowdLive = true;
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
   * position `FrameContext` already hands every system) because pushing the
   * player gently apart from a child means calling `Player.nudge`, which only
   * the real instance has.
   */
  private player: Player | null = null;

  private readonly camera: IsoCamera;
  private readonly arrivingByBus: number;

  constructor(
    collision: CollisionWorld,
    camera: IsoCamera,
    groundSampler: GroundSampler | null = null,
    // Trees big enough to climb — threaded down into every child's wander
    // driver so it can decide, on its own, whether one is worth stopping at.
    // Empty by default so nothing here breaks if a caller has none to offer.
    climbableTrees: readonly ClimbableTreeSeed[] = [],
    // Every railway bridge's own surface height at (x, z), or null off every
    // bridge — `PoiGraph`'s height-aware line-of-sight probe needs it to
    // stand a candidate edge's sample point on the deck rather than at
    // ground level (issue #116, Decision 8). Defaults to "no bridges
    // anywhere", which is every space but the park itself.
    bridgeHeightAt: (x: number, z: number) => number | null = () => null,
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
     * The declared ways between levels — `WalkSurfaces.connectors`, the same
     * closure `Game.ts` hands the player's own `NavGrid`. A child walking to
     * the Hat Shop on deck 2 climbs the lobby stair to get there, so their
     * lattice needs the connectors as much as the player's does.
     */
    connectors: () => readonly LevelConnector[] = () => [],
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

    // If the player named themselves after one of the pinned cast, that one
    // is not in the park — a family request (Jim, 4 August): "if the player
    // makes their name any of the canned names, that NPC isn't in the game."
    // The slot itself is not dropped, so the park still has `NPC_COUNT`
    // children: it just rolls a normal random kid instead, same as if this
    // pinned kid had never existed. Read once, at construction, rather than
    // subscribed to — a save's cast is fixed the moment the park is built,
    // same as everyone else's colours and hairstyle.
    const playerName = gameStore.get().player.name;
    const activePinned = PINNED_KIDS.filter((pinned) => pinned.name !== playerName);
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
    this.planner = new JourneyPlanner(
      collision,
      sample,
      connectors,
      // `bridgeCovers` is the same question `bridgeHeightAt` answers, asked as
      // a boolean: a point is over a bridge exactly when the bridge has a
      // surface height there. Derived rather than passed separately so the two
      // can never disagree about where a deck is.
      (x, z) => bridgeHeightAt(x, z) !== null,
      attractions,
    );
    // The waypoints stand on, and are classified by, the very grid the
    // children route on — one instrument for "can a child get there"
    // (the Architect's ruling, 6 Sep 2026; see poiGraph.ts's header). So the
    // planner comes first and the graph asks it for the garden's grid.
    const gardenGrid = this.planner.grid(SPACE_GARDEN);
    if (!gardenGrid) throw new Error('NpcSystem: the garden has no NavGrid to stand waypoints on');
    this.graph = new PoiGraph({ grid: gardenGrid, sample: this.planner.groundSampler });

    this.kids = new KidCrowd(NPC_COUNT);
    this.group.add(this.kids.crowd.group);

    const spawnNodes = this.graph.spawnNodes();
    const climberBudget: ClimberBudget = { active: 0, max: MAX_CONCURRENT_CLIMBERS };
    const riderBudget: ActivityBudget = { active: 0, max: MAX_CONCURRENT_RIDERS };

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

      const rolledColours = pickColours(rng);
      const colours: KidColours = pinned
        ? {
            skin: pinned.skin ?? rolledColours.skin,
            hair: pinned.hair ?? rolledColours.hair,
            outfit: pinned.outfit ?? rolledColours.outfit,
            shoe: pinned.shoe ?? rolledColours.shoe,
            bag: pinned.bag ?? rolledColours.bag,
          }
        : rolledColours;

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
      const shoes = CROWD_SHOE_KINDS[shoeRng.int(0, CROWD_SHOE_KINDS.length - 1)] ?? 'plain';
      const scale = rng.range(0.86, 1.04);

      const avatar: NpcAvatar =
        pinned && needsIndividualModel(pinned)
          ? this.buildIndividualAvatar(pinned, colours, hairStyle, scale, backpack, shoes)
          : this.kids.spawn(colours, hairStyle, scale, eyeVariant, backpack, shoes);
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
        chatBudget: this.chatBudget,
        arrivesByBus: i < this.arrivingByBus,
      });
      this.wanderDrivers.push(driver);

      const character = new NpcCharacter(
        avatar,
        driver,
        collision,
        node.x + rng.range(-0.8, 0.8),
        node.z + rng.range(-0.8, 0.8),
        rng.range(-Math.PI, Math.PI),
        name,
      );
      character.groundSampler = groundSampler;
      character.setWalkPhase(rng.range(0, TAU));
      this.characters.push(character);

      if (pinned?.petItemId) {
        const pet = this.buildPinnedPet(pinned.petItemId, pinned.name);
        if (pet) {
          // Drop it right on its owner rather than letting it follow in from
          // wherever `ParadeMember`'s own construction left it — the same
          // "no chase-in on spawn" courtesy `placeAt` gives every parade
          // member that pops in already placed. Facing is re-derived the
          // moment it starts moving (`ParadeMember.update` turns to face
          // wherever it is actually heading), so `0` here is only ever seen
          // for the first still frame.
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
      // Give them to children some way apart in the spawn order, so both pets
      // are not in the same corner of the park.
      const owner = this.characters[Math.floor((i * this.characters.length) / PET_COUNT)];
      if (!owner) continue;
      const member = this.pets.spawn();
      const root = member.root;
      this.petList.push({
        owner,
        root,
        body: root.getObjectByName(PET_BODY_NODE) ?? root,
        head: root.getObjectByName(PET_HEAD_NODE) ?? root,
        member,
        position: new Vector3().copy(owner.position),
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
    this.residentCollision = collision;
    this.residentGround = groundSampler;
    for (const spec of residents) this.addResident(spec);

    // Sized once everybody exists, residents included: `updateLabels` walks
    // `characters` and writes one distance per index, so a short array here
    // would silently stop measuring the last few.
    this.labelDistances = new Float32Array(this.characters.length);
    this.commitSkipped = new Uint8Array(this.characters.length);
  }

  /** Installs the building's ground sampler, so the ground floor is walkable. */
  setGroundSampler(sampler: GroundSampler): void {
    this.residentGround = sampler;
    for (const character of this.characters) character.groundSampler = sampler;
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
      this.residentCollision,
      start.x,
      start.z,
      rng.range(-Math.PI, Math.PI),
      spec.name,
    );
    character.groundSampler = this.residentGround;
    // The constructor could only guess with `terrainHeight`, which knows
    // nothing about a floor plate six hundred metres from the park — see
    // `NpcCharacter.settle` and `ResidentSpec.floorY`.
    character.settle(spec.floorY ?? 0);
    character.setWalkPhase(rng.range(0, TAU));
    spec.avatar.setExpression('neutral');
    this.characters.push(character);
  }

  /**
   * Gives the crowd the real player, once it exists — see `World.attachPlayer`
   * and the `player` field's own doc. Lets `update` push a child gently apart
   * from the player instead of letting them walk through each other (design
   * feedback #31d).
   */
  attachPlayer(player: Player): void {
    this.player = player;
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

  /**
   * Every child in the crowd, for a system that wants to read or briefly take
   * over one of them — currently just `world/TreeClimbing.ts`, which reads
   * each one's driver to spot a climb in progress and pose it accordingly.
   */
  get all(): readonly NpcCharacter[] {
    return this.characters;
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
      if (onTheTrain(character)) continue;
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

    this.crowdLive = this.crowdLiveAt(context.playerPosition.x, context.playerPosition.z);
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

    // The player's hop is the cue for the giggle-hop. Reading the action rather
    // than the Player keeps this system's only dependency the collision world.
    const playerHopped = context.input.justPressed('jump');

    // Chatting (additive): how long the player has stood still, and whether
    // they have a hat on — computed once per frame here, rather than in every
    // driver, and handed down through `NpcCharacter.update`. See
    // `DriverContext.playerStationaryFor`/`playerWearingHat` in `driver.ts`.
    const playerSpeed = dt > 0 ? this.playerPosition.distanceTo(this.lastPlayerPosition) / dt : 0;
    this.playerStationaryFor =
      playerSpeed > CHAT_STATIONARY_SPEED_EPS ? 0 : this.playerStationaryFor + dt;
    this.lastPlayerPosition.copy(this.playerPosition);
    const playerWearingHat = this.player?.wornHat != null;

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
      const plan = this.simLod.plan(i, dt, playerHopped, this.steppedEveryFrame(character, i));
      this.commitSkipped[i] = plan & SIM_POSE ? 0 : 1;
      if (plan === 0) continue;

      const charDt = this.simLod.stepDt;
      character.update(
        charDt,
        elapsed,
        this.playerPosition,
        this.simLod.stepHopped,
        this.playerStationaryFor,
        playerWearingHat,
        (plan & SIM_POSE) !== 0,
      );
      // Only an individually-modelled avatar has anything here — the
      // simulated ponytail's physics update, today. Must run after
      // `character.update` has posed this frame; see `NpcAvatar.tick`'s own
      // doc comment.
      character.avatar.tick?.(charDt);
    }

    this.separate(dt);
    this.separateFromPlayer(dt);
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
      if (member) this.kids.crowd.commit(member);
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
   * - **she is talking**, bubble up.
   * - **she is near the player** ({@link EVERY_FRAME_NEAR_PLAYER}), seen or not.
   * - **the camera sees her**, or could see her shadow: `NpcView.onScreen`,
   *   the single owner of "on screen" for NPC simulation.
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
      character.isAirborne ||
      character.holdsGround ||
      onTheTrain(character)
    ) {
      return true;
    }
    if (this.speechTextOf(index) !== null) return true;
    const at = character.position;
    if (at.distanceToSquared(this.playerPosition) < EVERY_FRAME_NEAR_PLAYER * EVERY_FRAME_NEAR_PLAYER) return true;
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
  }

  // ---------------------------------------------------------------- internals

  /**
   * Pushes overlapping children apart.
   *
   * Twelve characters is 66 pairs, which is cheaper than adding twelve moving
   * circles to a collision world built for tree trunks — and far better
   * behaved, because a collider would make every child a wall the others grind
   * against. Relaxation moves both parties half the overlap and stops, so it
   * cannot oscillate.
   */
  /**
   * `dt` because the correction is **rate-limited**, exactly as
   * `separateFromPlayer` already limits its own.
   *
   * It was not, and at the old 1.0 m {@link SEPARATION} that never showed:
   * the worst single correction two children could need was half a metre, which
   * hides under `check:jitter`'s 1 m own-step bound. Widening the separation to
   * a whole child brought it out — 118 violations, worst step 1.209 m — because
   * an unlimited push moves a child further in one frame than they can walk in
   * twenty. `MAX_DEPENETRATION_SPEED` is the same 3 m/s escort the collision
   * world uses to ease anything out of anything else, and using it here means
   * two children who end up overlapping *slide* apart over a few frames instead
   * of snapping.
   */
  private separate(dt: number): void {
    const maxPush = MAX_DEPENETRATION_SPEED * dt;
    for (let a = 0; a < this.characters.length; a += 1) {
      const first = this.characters[a];
      if (!first) continue;
      // A frozen character is furniture: nothing pushes them and they push
      // nothing. Skipping the outer one early also keeps this O(n^2) loop off
      // the seven hotel residents entirely.
      if (this.elsewhere.has(first)) continue;
      for (let b = a + 1; b < this.characters.length; b += 1) {
        const second = this.characters[b];
        if (!second || this.elsewhere.has(second)) continue;
        first.separateFrom(second, SEPARATION, maxPush);
      }
    }
  }

  /**
   * Pushes a child gently apart from the player, and the player gently apart
   * from the child — design feedback #31d, "the player and NPCs cannot walk
   * through each other". The same relaxation `separate` already uses for
   * child↔child (see `circleSeparation`, which this and `NpcCharacter.
   * separateFrom` both now share), just with the player's own girth on one
   * side.
   *
   * Never a hard stop: this only ever moves each side by (at most) half of
   * however much they overlap, split evenly, so a child brushing past the
   * player slides round them rather than snagging. `MAX_DEPENETRATION_SPEED`
   * (see `Collision.ts` — the fix for design feedback #17's "fling") caps how
   * far either side can be shoved in one frame, for the one case ordinary
   * walking can never produce on its own: a child or the player arriving
   * already embedded in the other, e.g. a teleport or a space change landing
   * them on top of each other.
   *
   * The player's half goes through `Player.nudge`, which re-resolves them
   * against the ordinary collision world — so this can never push the player
   * through a wall or a tree to get them away from a child — and never
   * touches `Player.velocity`, so (exactly like `resolve`'s own escorting)
   * being nudged apart from a child can never be mistaken for player input
   * and banked as speed.
   *
   * ## Furniture: a seated child, and a riding player
   *
   * Something sitting down cannot step aside, so the other one does — the
   * whole correction (the full overlap, both halves), capped as ever:
   *
   * - **a riding player is furniture.** Whatever has her — a cushion at story
   *   time (#718), a seat, a cart — is placing her each frame, and
   *   `Player.nudge` has no riding guard, so a child walking past used to slide
   *   her off her seat by the half it pushed. Now the child takes it all. This
   *   is park-wide, for every ride, deliberately: no ride wants its passenger
   *   shoved by a passer-by.
   * - **a seated child is furniture** (`NpcCharacter.seated`, the library's
   *   children on their cushions): the player takes it all, through
   *   `Player.nudge`, so the child stays exactly on her cushion.
   * - **both**: neither can move, so neither is moved.
   * - **a child riding the train pushes nobody, and nobody pushes her**
   *   ({@link walledOff}): the train places her in her seat every frame, and
   *   she is solid to the player as the carriage she sits in is — a body in
   *   the world round her seat (`ParkTrain.riderBodies`), met by the player's
   *   walk, which touches it and goes no further. This pass keeps two bodies
   *   1.52 m apart, nothing like touching, and pushes; as furniture here (the
   *   player taking the whole correction, as for a cushion) she did harm both
   *   ways. Stood up on the carriage, the player
   *   was nudged along its top — the 1.52 m the two keep apart reaches most of
   *   a carriage — until a backrest turned the nudge sideways and off its
   *   side (#817, seed 6). On the platform, walking into a standing carriage
   *   with a child sat on its near side, she was shoved back out of the tub
   *   her own step had just put her a little way into, and back in, every few
   *   frames, up to 0.37 m inside its side (#807, seeds 5, 6 and 12).
   * - **a player standing still is furniture** (`Player.isStandingStill`): a
   *   child walking past her goes round her, and she is not shoved. Waiting
   *   on a platform for the train, the children walking up to their own
   *   waiting spots (`TrainStop.waitX`, 1.28 m from where the chip stands
   *   her, inside the 1.52 m the two keep apart) used to push her half the
   *   overlap a frame, a metre across the platform in ten seconds, into the
   *   train's way — and the train, which stops for anybody in its way, stood
   *   short of the station for her, then she was pushed on off the platform's
   *   edge onto the track (22 Oct 2026, check:solids clause 13). Walking, she
   *   takes her half as before: she is in charge of where she goes.
   */
  private separateFromPlayer(dt: number): void {
    const player = this.player;
    if (!player) return;

    const maxPush = MAX_DEPENETRATION_SPEED * dt;
    const playerRiding = player.riding;
    const playerStill = player.isStandingStill;

    for (const character of this.characters) {
      // A climbing child's (x, z) is the tree it is up, not somewhere it is
      // standing — see `NpcCharacter.separateFrom`'s identical guard. A
      // scripted one's is a bus seat, and this is the pass that would shove the
      // player's own seatmate out through the bodywork beside her.
      if (character.climbing || character.scripted) continue;
      // A rider is a solid in the world, not a push (`walledOff`).
      if (this.walledOff(character)) continue;
      // Two pieces of furniture: nobody can step aside, so nobody is moved.
      // A rider never gets here (`walledOff`); `check:solids`' riders-push-her
      // lets one through, a walking child like any other, to see the clause
      // catch it pushing her.
      const childSeated = character.seated;
      if (childSeated && playerRiding) continue;
      // A child standing at her place to wait for the train
      // (`NpcCharacter.holdsGround`) is furniture to the walking player, who
      // goes round her — but she steps aside for a player standing still (a
      // link that stood them on one spot), and for one a ride is placing.
      const childHolding = character.holdsGround && !playerRiding && !playerStill;
      // One above the other — she is stood on a wall or a table — and so not
      // in each other's way at all. See `separatedByHeight`.
      const at = player.position;
      if (separatedByHeight(character.position.x, character.position.y, character.position.z, at.x, at.y, at.z)) continue;

      const push = circleSeparation(
        character.position.x,
        character.position.z,
        player.position.x,
        player.position.z,
        PLAYER_SEPARATION,
      );
      if (!push) continue;

      if (childSeated || childHolding || playerRiding || playerStill) {
        // One side is furniture, so the other takes the whole correction —
        // both halves `circleSeparation` split between them — at the same cap.
        // A seated child first: she cannot step aside at all, so a player
        // standing against her cushion is the one moved; then a child at her
        // place to wait, whom a walking player goes round.
        const wholeX = push.dx * 2;
        const wholeZ = push.dz * 2;
        const whole = Math.hypot(wholeX, wholeZ);
        const cap = whole > maxPush ? maxPush / whole : 1;
        if (childSeated || childHolding) {
          // From a seated child, what she sits on is taken: no step to the
          // player, so the shove holds her off it (`Player.nudge`).
          player.nudge(wholeX * cap, wholeZ * cap, character.seated);
        } else {
          character.position.x -= wholeX * cap;
          character.position.z -= wholeZ * cap;
        }
        continue;
      }

      const magnitude = Math.hypot(push.dx, push.dz);
      const scale = magnitude > maxPush ? maxPush / magnitude : 1;
      const dx = push.dx * scale;
      const dz = push.dz * scale;

      character.position.x -= dx;
      character.position.z -= dz;
      player.nudge(dx, dz);
    }
  }

  /**
   * **Is this child of the crowd riding the train** — sat inside a carriage,
   * placed in her seat by the train every frame, and solid there to the
   * player as the carriage is (`ParkTrain.riderBodies`)? Then she and the
   * player never push each other, wherever the player is: up on the carriage
   * (#817) or walking into it from the platform (#807). She meets the player
   * by touching, never further. See {@link separateFromPlayer}.
   */
  private walledOff(character: NpcCharacter): boolean {
    return onTheTrain(character);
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
      if (this.elsewhere.has(character) || onTheTrain(character) || character.climbing || character.scripted || character.seated) {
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

  /** Trots each pet along behind its child. */
  private updatePets(dt: number, elapsed: number): void {
    for (const pet of this.petList) {
      // Still with her child, wherever that child is held still.
      if (this.elsewhere.has(pet.owner)) continue;
      const owner = pet.owner.position;
      const facing = pet.owner.facingAngle;

      // Aim for a spot behind the child, in the direction they are facing.
      const targetX = owner.x - Math.sin(facing) * PET_TRAIL;
      const targetZ = owner.z - Math.cos(facing) * PET_TRAIL;

      const dx = targetX - pet.position.x;
      const dz = targetZ - pet.position.z;
      const distance = Math.hypot(dx, dz);

      // Catch up quickly when left behind, dawdle when already there — which is
      // exactly how a small animal on a lead behaves.
      const follow = Math.min(1, dt * (2.5 + distance * 3.5));
      pet.position.x += dx * follow;
      pet.position.z += dz * follow;
      pet.position.y = owner.y;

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

    if (pinned.hat) {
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
   * only if the id is not a real catalogue entry — defensive, since these are
   * all string literals authored alongside their `PinnedKidSpec`.
   */
  private buildPinnedPet(itemId: string, ownerName: string): ParadeMember | null {
    const item = shopItem(itemId);
    if (!item) return null;
    return new ParadeMember(`pinned-pet:${ownerName}`, item);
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

    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      this.labelDistances[i] = character
        ? character.position.distanceTo(camera.focusPoint)
        : Infinity;
    }

    this.labelOrder.sort((a, b) => (this.labelDistances[a] ?? 0) - (this.labelDistances[b] ?? 0));

    for (let rank = 0; rank < this.labelOrder.length; rank += 1) {
      const i = this.labelOrder[rank];
      if (i === undefined) continue;
      const character = this.characters[i];
      const label = this.labels[i];
      if (!character || !label) continue;

      if (rank >= VISIBLE_LABEL_CAP) {
        label.withhold();
        continue;
      }

      label.sprite.position.set(
        character.position.x,
        character.position.y + character.avatar.height + LABEL_HEIGHT_OFFSET,
        character.position.z,
      );
      label.updateScreenSize(camera.worldUnitsPerPixel, this.labelDistances[i] ?? 0);
    }
  }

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
      if (character.isAirborne) continue;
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

    for (let i = 0; i < this.characters.length; i += 1) {
      const character = this.characters[i];
      const bubble = this.bubbles[i];
      if (!character || !bubble) continue;

      bubble.setText(this.speechTextOf(i));
      bubble.anchorAt(
        character.position.x,
        character.position.y + character.avatar.height + BUBBLE_HEIGHT_OFFSET,
        character.position.z,
      );
      bubble.updateScreenSize(camera);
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

function pickColours(rng: Rng): KidColours {
  return {
    skin: rng.pick(KID_SKIN_TONES).colour,
    hair: rng.pick(HAIR_COLOURS),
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
