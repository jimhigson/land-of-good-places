import { Group, Vector3 } from 'three';
import { Rng, turnTowards } from '../../core/mathUtils';
import { createPet, PET_RENDER_HEIGHT, type PetKind } from '../../art/models/pets';
import { dressForSeason } from '../../art/models/petClothes';
import { createRipika, WILD_RIPIKA_PALETTE } from '../../art/models/ripika';
import type { CreatureHandle } from '../../art/style/asset';
import { visiblePoints } from '../../art/style/measure';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { ManagedLabel } from '../../ui/LabelManager';
import { PLAYER_RADIUS } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import type { IsoCamera } from '../../core/IsoCamera';
import type { FrameContext } from '../../core/types';
import { pressZone, type InteractZone } from '../interact';
import { INVITE_LABEL, wayOffStage, type PetGuest, type StageFloor } from '../petInvite/invites';
import { shopItem } from './shops/catalogue';
import { AXOLOTL_PET } from './shops/axolotlPet';
import { KEEB_KERB_PET } from './shops/keebKerbPet';
import { CrowdBody } from '../../entities/npc/crowdBody';
import { segmentDistance, walksStraight } from '../../entities/parade/petFooting';
import type { Physics } from '../../physics/Physics';
import { gameStore } from '../../state';
import type { Burrow } from './roofMeadow';
import type { Actor, ParkPlayers } from '../players';

/**
 * **Pets living about the place** (#406): the roof garden's long grass, and the
 * arcade's Keeb-Kerb.
 *
 * Jim, 30 August 2026, asked for animals *"of the same kinds as you can have
 * for pets roaming in the long grass"* that become hers. They were a chase until
 * 25 December 2026: *"Now let's make all pets collected non-forcefully- the
 * player asks them 'do you want to be my pet?' Then they nod."* (#1085). So they
 * potter about, stop to look at her, and never run from her; "Invite to join" is
 * up whenever she is near one, and pressing it hands the animal to the scene
 * every pet is asked in (`world/petInvite/`).
 *
 * ## One definition, all the way through
 *
 * A bunny here is `createPet('bunny')`, the factory the shop pen, the parade and
 * the hotel bed use, and it grants that species' own catalogue entry: **the pet
 * she asks is the pet she owns**. The one with a colour of its own is RiPika:
 * the same `createRipika()` with {@link WILD_RIPIKA_PALETTE}, so she is not a
 * second identical yellow mouse behind the one every player starts with.
 *
 * ## Burrows, and why the population never empties or fills
 *
 * A creature pops out of a burrow, potters for a while, then crosses to a
 * **different** burrow and is gone; new ones come up behind it. The roof is
 * never empty on a second visit and never fills with animals nobody asked. None
 * goes down while she is within {@link SAFE_DIVE_RANGE}, so walking up to one is
 * always progress.
 */

/**
 * How near she must come for "Invite to join" to come up, metres on the ground,
 * from her to the creature. Jim: *"any time you are near one"* — about a
 * dozen of her strides, a comfortable "that one!" distance on a phone.
 */
export const INVITE_OFFER_RADIUS = 7;

/**
 * How far she may then be before it goes again: further than
 * {@link INVITE_OFFER_RADIUS}, so a creature trotting about at the edge of her
 * reach does not blink the chip on and off. Inside {@link SAFE_DIVE_RANGE},
 * so a creature whose chip is up never goes down a hole.
 */
export const INVITE_KEEP_RADIUS = 8.5;

/** How fast it potters, metres a second: well under her walk, so she catches it up in a few steps. */
const POTTER_SPEED = 1.9;

/** Seconds it potters for, and how long it then stops to look about: at her, if she is near. */
const POTTER_SECONDS = [1, 2.4] as const;
const PAUSE_SECONDS = [0.9, 2.2] as const;

/** How fast it turns to look at her, radians a second, and how hard its legs go as it potters. */
const LOOK_TURN = 5;
const POTTER_STRIDE = 0.45;

/** What it says as it appears. */
export const helloFrom = (name: string): string => `Hello from ${name}!`;

/** It will not go down a hole while she is this close. See the class doc — this
 *  is what makes "she cannot fail" true rather than nearly true. Never less
 *  than {@link INVITE_KEEP_RADIUS}: a creature with its chip up stays out. */
const SAFE_DIVE_RANGE = 9;

/** Seconds it must be above ground before it may even think about leaving, so
 *  a creature can never surface and vanish before she has crossed the roof. */
const TIME_ABOVE_GROUND = [35, 60] as const;

/** Seconds between one leaving (or going with her) and the next surfacing. */
const RESPAWN_DELAY = [3, 6] as const;

/** Seconds before the first one surfaces on a roof nobody has lived yet. */
const FIRST_EMERGENCE = 1.5;

/** Seconds to climb out of / drop into a burrow. */
const EMERGE_SECONDS = 0.55;
const DIVE_SECONDS = 0.45;

/** How long its hello stays up. */
export const ANNOUNCE_SECONDS = 4;

/** Walking and getting less than half of it for this long, seconds: something is in its way, and it goes elsewhere. */
const HELD_UP_SECONDS = 0.5;
/** The same on its way off a scene's floor, where the two of them are waiting for it. */
const HELD_UP_ASIDE_SECONDS = 0.2;

/** How long one that could not get home stays out before it tries again, seconds. */
const HOME_AGAIN_SECONDS = 3;

/** How far it may be from its destination and count as arrived. */
const ARRIVE_RADIUS = 0.8;

/** How far clear of a scene's floor one goes that was on it, metres. */
const OFF_STAGE_BY = 0.3;
/** How fast it goes, metres a second: a trot, so the two of them are not kept waiting. */
const OFF_STAGE_SPEED = 3;
/** How far off it looks for somewhere to stand, metres, and how finely. */
const OFF_STAGE_WITHIN = 7;
const OFF_STAGE_STEP = 0.5;

const _wayOff = /* @__PURE__ */ new Vector3();

/**
 * The most unseen time a habitat lives on her arrival: enough for an empty one
 * to fill to `population` — the first emergence, then every place surfacing at
 * the slowest respawn. Anything older than this changes nothing she could tell
 * apart: a roof that has been full for a minute and one that has been full for
 * an hour look the same.
 */
function catchUpSeconds(population: number): number {
  return FIRST_EMERGENCE + population * (RESPAWN_DELAY[1] + EMERGE_SECONDS);
}

/**
 * The step that unseen time is lived in. Coarse — the whole point is to be
 * cheap — but finer than anything it steps through: the shortest phase is a
 * {@link DIVE_SECONDS} dive, four or five steps, and a stride is already
 * clamped to the distance left (`step`), so no creature passes its
 * destination however long the step.
 */
const CATCH_UP_STEP = 0.1;

/**
 * The kinds that roam, and which catalogue entry each one is.
 *
 * All of them — Jim ruled that Trilla and RiPika are in. The map is the only
 * place a creature here is tied to a thing she can have.
 */
const CATALOGUE_FOR_KIND: Readonly<Record<PetKind, string>> = {
  bunny: 'pet.bunny',
  kitten: 'pet.kitten',
  mouse: 'pet.mouse',
  puff: 'pet.puff',
  // This one is a *different colourway of the same factory*, so it gets its
  // own catalogue entry: the one that joins her is the colour she asked.
  ripika: 'pet.ripikaWild',
  keebKerb: KEEB_KERB_PET.id,
  axolotl: AXOLOTL_PET.id,
};

/**
 * **Where they live, and who.** The roof garden's long grass is one
 * habitat (`roofWildlife.ts`); the arcade's room is the other
 * (`world/arcade/wildKeebKerb.ts`). How they behave is this class's, and is the
 * same in both: a habitat only says where they may be and who comes.
 *
 * Coordinates are **habitat-local**: the cells, the burrows and a creature's
 * `x`/`z` are measured from `origin`, which is where the habitat's own root
 * stands in the world. See `playerXZ` for why that boundary is crossed in
 * exactly two places.
 */
export interface WildHabitat {
  /** Names the root group: `wild-pets-<name>`. */
  readonly name: string;
  /** Seeds its own random walk, so one habitat's animals never change another's. */
  readonly seed: number;
  /** Where the habitat's root stands, world metres. */
  readonly originX: number;
  readonly originZ: number;
  /** Where a creature may choose to go, habitat-local. */
  readonly cells: readonly { readonly x: number; readonly z: number }[];
  /**
   * The holes they come out of and go home down. `null` is a habitat with
   * none: a creature is simply there, standing, and never leaves.
   */
  readonly burrows: readonly Burrow[] | null;
  /**
   * How far a creature sinks down a burrow to be gone, metres: deeper than
   * whatever it hides in, so not even its ears are left standing in the hole.
   * Zero where there are no burrows.
   */
  readonly sinkDepth: number;
  /** Who may come out next. */
  readonly kinds: readonly PetKind[];
  /** How many may be out at once, asked before every emergence: zero stops them coming. */
  population(): number;
  /**
   * Whether a body of `radius` may run in a straight line from one point to
   * another, habitat-local — asked of every destination it considers, so it
   * never chooses a run through something solid. Absent: anywhere in `cells`
   * is a fair run, as far as the habitat minds.
   */
  readonly clearRun?: (fromX: number, fromZ: number, toX: number, toZ: number, radius: number) => boolean;
  /**
   * **The world they are solid in.** Given it, each has a body while it is out
   * ({@link CrowdBody}, the crowd's and her companions' own), so it walks round
   * or up to what is solid and never into it, and only sets off somewhere it can
   * walk straight to. The roof's went through its pavilion without one: the
   * grass has nothing standing in it, but the straight line between two patches
   * of it does. Absent, they walk as the habitat says and touch nothing.
   */
  readonly physics?: Physics;
}

type Phase = 'emerging' | 'roaming' | 'leaving' | 'diving';

interface WildOne {
  readonly uid: string;
  readonly kind: PetKind;
  readonly handle: CreatureHandle;
  readonly displayName: string;
  phase: Phase;
  /** Seconds spent in the current phase. */
  phaseAge: number;
  /** Seconds above ground, for {@link TIME_ABOVE_GROUND}. */
  age: number;
  /** How long it is willing to stay out this time. */
  patience: number;
  x: number;
  z: number;
  yaw: number;
  destX: number;
  destZ: number;
  /** The hole it is heading for, once it has decided to leave. */
  target: Burrow | null;
  /** Pottering, or stopped, and for how much longer. */
  speed: number;
  spurt: number;
  walkPhase: number;
  /** How far any of it reaches from its axis, standing or running ({@link planRadius}): what a run must leave room for. */
  readonly radius: number;
  /** "Invite to join" is up over it: in {@link INVITE_OFFER_RADIUS}, and not yet out of {@link INVITE_KEEP_RADIUS}. */
  offered: boolean;
  /** The same, for a child who is not player one: each child's chip comes and goes by her own distance. */
  offeredToOther: boolean;
  /** Its solid body, while it is out and about ({@link WildHabitat.physics}). `x` and `z` are where its feet are. */
  body: CrowdBody | null;
  /** How long it has been walking and getting nowhere, seconds. */
  heldUp: number;
  /** Where it is going, off a scene's floor it was on, and how many such places it was held up on the way to. */
  asideTo: { readonly x: number; readonly z: number } | null;
  heldUpAside: number;
}

export class WildPets {
  readonly root = new Group();

  private readonly camera: IsoCamera;
  private readonly habitat: WildHabitat;
  /**
   * Where the top of a pet is, for the announcement's anchor and for how far a
   * creature sinks when it dives: a pet's height, or the habitat's
   * {@link WildHabitat.sinkDepth} where that is deeper.
   */
  private readonly petTop: number;
  private readonly rng: Rng;
  private readonly burrows: readonly Burrow[];
  private readonly cells: readonly { readonly x: number; readonly z: number }[];
  private readonly live: WildOne[] = [];
  /**
   * "Hello from Bunny!" — over the creature, and the same item as its chip (`wildPet:<uid>`),
   * so the two are never both drawn over it. It
   * is `speech`, below the chip: nobody pressed anything, and the chip is what
   * she needs to ask it.
   */
  private readonly bubble = new SpeechBubble({ id: 'wild-pet-announce', item: '', kind: 'speech' }, PALETTE.markerLemon);

  /**
   * Seconds until the next one surfaces. The first waits {@link FIRST_EMERGENCE}
   * where there are burrows to climb out of; a habitat with none (the arcade's
   * Keeb-Kerb) has nothing to surface from, so its creature is simply there on
   * the first frame she sees — the same on every machine, whatever its frame
   * rate, which is also what lets `check:render-budget` count the room it is in.
   */
  private nextEmergence: number;
  /** Seconds of the roof's life banked while it was not drawn — see {@link passUnseen}. */
  private unseen = 0;
  /** Which creature the announcement is currently over, and for how long. */
  private announcing: WildOne | null = null;
  private announceLeft = 0;
  private minted = 0;
  /** How a press asks one to join her: `Game`'s (`PetInvites.ask`). Null, in the unit tests: it joins her at once. */
  invite: ((guest: PetGuest) => boolean) | null = null;
  /**
   * Every child in the park ({@link attachPlayers}), where this floor serves
   * them all (the roof garden): an animal keeps clear of, looks at and is
   * offered to whichever child is nearest it. Null where it is player one's
   * alone, as it always was.
   */
  private players: ParkPlayers | null = null;
  /** Each other child than player one, in this floor's own coordinates: {@link playerXZ}, for her. */
  private readonly otherXZ: Vector3[] = [];
  private others = 0;

  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  /** The child nearest (x, z), floor-local, as a floor-local point: player one with one player. */
  private nearestChild(x: number, z: number): Vector3 {
    let best = this.playerXZ;
    let bestDistance = Math.hypot(x - best.x, z - best.z);
    for (let i = 0; i < this.others; i += 1) {
      const other = this.otherXZ[i]!;
      const distance = Math.hypot(x - other.x, z - other.z);
      if (distance < bestDistance) {
        best = other;
        bestDistance = distance;
      }
    }
    return best;
  }
  /**
   * **The height of the floor they run on, world metres** — where {@link root}
   * is drawn, read off the scene graph in {@link update}.
   *
   * It was `0`, written into every zone. The roof garden's floor stands at
   * `BUILDING_BASE_Y`, which follows the castle's footing and so the seed:
   * -6.82 m on the park this was measured on, with her standing at -6.81.
   * `Selection` drops any zone more than `ZONE_HEIGHT_TOLERANCE` (2.2 m) off
   * her height, so on such a seed its chip could never come up by being
   * near one at all, and a press from a tap walked her over and then found her
   * "out of reach" and did nothing. Only seeds whose castle stands near zero
   * height worked — "the option … only appears occasionally" (Jim).
   * The arcade's room is at 0, which is why Keeb-Kerb always could be.
   */
  private floorY = 0;
  /**
   * The player, **in this floor's own coordinates** — never in world ones.
   *
   * ## The one conversion, and why it is the only one
   *
   * Everything else in this class is floor-local: the meadow's cells, the
   * burrows, a creature's `x`/`z`, and the `root` group they hang off, which
   * the shell has already offset to wherever this floor stands. Two things
   * arrive from outside in *world* metres and have to be met at the boundary
   * rather than deeper in — the player's position coming in, and an
   * {@link InteractZone} going out.
   *
   * **This was a genuine, total failure of the feature, not a tidy-up.** The
   * player's world position was being compared against local creature
   * coordinates directly. On the ground floor the two agree closely enough
   * that nothing looked wrong; on the roof garden, which since #377/#380
   * stands 600 m along +X from the mall, standing *exactly on top of* a bunny
   * measured **1341.6 m** away. Every distance in the file was that number:
   *
   * - `SAFE_DIVE_RANGE` was never once satisfied, so the dive gate — the rule
   *   that makes "she cannot fail" literally true rather than nominally —
   *   never engaged at all,
   * - and the zone stood 1341.6 m from her, so the chip could not appear
   *   and **no creature could ever be hers**, which is the entire feature.
   *
   * Nothing was red. `tsc` cannot see it (both are numbers), the check chain
   * has no opinion on it, and the unit tests fed the class local coordinates
   * from both sides, so they agreed with each other and with nothing else.
   * It was found by standing a real player on a real creature in a real
   * browser and printing the distance the game believed in — which is the
   * only instrument that could have found it.
   */
  private readonly playerXZ = new Vector3();
  /** Where this floor's plate stands, so the two conversions above are one
   *  subtraction and one addition against a single owner. */
  private readonly originX: number;
  private readonly originZ: number;

  constructor(habitat: WildHabitat, camera: IsoCamera) {
    this.camera = camera;
    this.habitat = habitat;
    this.root.name = `wild-pets-${habitat.name}`;
    this.rng = new Rng(habitat.seed);
    this.burrows = habitat.burrows ?? [];
    this.nextEmergence = habitat.burrows ? FIRST_EMERGENCE : 0;
    this.cells = habitat.cells;
    this.originX = habitat.originX;
    this.originZ = habitat.originZ;
    this.petTop = Math.max(PET_RENDER_HEIGHT, habitat.sinkDepth);
    this.root.add(this.bubble.sprite);
  }

  /** The announcement bubble, registered with the park's `LabelManager` by `World`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [this.bubble];
  }

  /** True when there is anywhere for them to live at all. A roof with no
   *  meadow (a floor plate too small, every patch blocked) simply has no wild
   *  animals rather than throwing. */
  get inhabited(): boolean {
    return (this.habitat.burrows === null || this.burrows.length > 0) && this.cells.length > 0;
  }

  /** How many are out right now, for the checks: the arcade's Keeb-Kerb is one, and none once it is hers. */
  get out(): readonly {
    readonly kind: PetKind;
    readonly uid: string;
    /** World metres. */
    readonly x: number;
    /** What it stands on: its feet, or the floor over it while it is down its burrow. */
    readonly y: number;
    readonly z: number;
    readonly radius: number;
    /** How tall it stands, metres: its handle's own `height`. */
    readonly height: number;
  }[] {
    return this.live.map((one) => ({
      kind: one.kind,
      uid: one.uid,
      x: this.originX + one.x,
      y: this.floorY + Math.max(0, one.handle.root.position.y),
      z: this.originZ + one.z,
      radius: one.radius,
      height: one.handle.height,
    }));
  }

  /**
   * One frame of the roof **as she can see it** — `Building` calls this only
   * while the roof is drawn, and {@link passUnseen} otherwise.
   *
   * Any time banked while the roof was not drawn is lived first, so the
   * animals are wherever that time would have taken them before this frame's
   * step. See {@link catchUp}.
   */
  update(context: FrameContext): void {
    if (!this.inhabited) return;
    this.readFloor();
    // Back in the world, each where it fits: whatever has come to stand where
    // it was, it is never drawn inside it.
    for (const one of this.live) if (one.body && !one.body.enabled) this.standClear(one);
    // World in, floor-local from here down. See `playerXZ`.
    this.playerXZ.set(
      context.playerPosition.x - this.originX,
      0,
      context.playerPosition.z - this.originZ,
    );
    // Every other child, the same way. None with one player.
    const all = this.players?.all;
    this.others = all ? all.length - 1 : 0;
    for (let i = 0; i < this.others; i += 1) {
      const { position } = all![i + 1]!.player;
      (this.otherXZ[i] ??= new Vector3()).set(position.x - this.originX, 0, position.z - this.originZ);
    }
    if (this.unseen > 0) this.catchUp(context.elapsed);
    this.liveFor(context.dt, context.elapsed);
    this.sizeAnnouncement();
  }

  /**
   * **A frame in which the roof is not drawn** (120 fps plan, step 3): nothing
   * is moved, posed, built or announced — the time is only banked, and the
   * next frame that *is* drawn lives it ({@link catchUp}).
   *
   * Before this the roof ran in full wherever she was, which also meant
   * building and disposing a pet model in an undrawn space every minute or so
   * for the whole session.
   */
  passUnseen(dt: number): void {
    if (!this.inhabited) return;
    this.unseen += dt;
    for (const one of this.live) if (one.body?.enabled) one.body.setEnabled(false);
  }

  /**
   * **A scene's own floor** (`Parade.keepOffStage`, and the children's): while one
   * is set, one on it potters off the nearest way, one coming to it stops at its
   * edge, and none comes up or goes home there. They carry on when it is `null`.
   */
  keepOffStage(stage: StageFloor | null): void {
    this.stage = stage;
    if (!stage) return;
    for (const one of this.live) {
      one.asideTo = null;
      if (one.phase === 'emerging' || one.phase === 'diving' || !this.crossesStage(one, { x: one.destX, z: one.destZ }, one.radius)) continue;
      // Going nowhere now: it looks for somewhere else from here.
      one.phase = 'roaming';
      one.target = null;
      one.destX = one.x;
      one.destZ = one.z;
    }
  }
  private stage: StageFloor | null = null;

  /** None of them is on the scene's floor. */
  get stageClear(): boolean {
    return this.live.every((one) => !this.onStage(one, one.radius));
  }

  /** Whether a straight run between the two goes over the scene's floor. */
  private crossesStage(from: { readonly x: number; readonly z: number }, to: { readonly x: number; readonly z: number }, radius: number): boolean {
    if (!this.stage) return false;
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.5));
    for (let i = 0; i <= steps; i += 1) {
      if (this.onStage({ x: from.x + ((to.x - from.x) * i) / steps, z: from.z + ((to.z - from.z) * i) / steps }, radius)) return true;
    }
    return false;
  }

  /** The nearest place off the scene's floor that it can walk straight to; held up on its way to one, the next nearest, and so on. */
  private offStageFrom(one: WildOne): { readonly x: number; readonly z: number } {
    let skip = one.heldUpAside * 3;
    for (let away = OFF_STAGE_STEP; away <= OFF_STAGE_WITHIN; away += OFF_STAGE_STEP) {
      for (let i = 0; i < 16; i += 1) {
        const x = one.x + Math.sin((i * Math.PI) / 8) * away;
        const z = one.z + Math.cos((i * Math.PI) / 8) * away;
        if (this.onStage({ x, z }, one.radius + OFF_STAGE_BY)) continue;
        if (one.body && !walksStraight(one.body, { x: this.originX + x, y: one.body.feet.y, z: this.originZ + z })) continue;
        // Not by walking into her, or into another of them.
        const her = this.nearestChild(one.x, one.z);
        if (segmentDistance(her.x, her.z, one.x, one.z, x, z) < Math.min(PLAYER_RADIUS + one.radius, this.playerDistance(one) - 0.05)) continue;
        if (this.live.some((other) => other !== one && segmentDistance(other.x, other.z, one.x, one.z, x, z) < Math.min(other.radius + one.radius, Math.hypot(other.x - one.x, other.z - one.z) - 0.05))) continue;
        if (skip-- > 0) continue;
        // Aimed past it: it counts as there {@link ARRIVE_RADIUS} short.
        return { x: x + Math.sin((i * Math.PI) / 8) * ARRIVE_RADIUS, z: z + Math.cos((i * Math.PI) / 8) * ARRIVE_RADIUS };
      }
    }
    one.heldUpAside = 0;
    return one;
  }

  /** Whether `at`, local to the floor, is within `more` of the scene's; {@link _wayOff} is then the way off it. */
  private onStage(at: { readonly x: number; readonly z: number }, more: number): boolean {
    return this.stage !== null && wayOffStage(this.stage, this.originX + at.x, this.originZ + at.z, more, _wayOff);
  }

  /** Where the floor they stand on is drawn — see `floorY`. A few parents up to the scene, once a drawn frame. */
  private readFloor(): void {
    this.root.updateWorldMatrix(true, false);
    this.floorY = this.root.matrixWorld.elements[13] ?? 0;
  }

  /**
   * **Its body, stood where it is — or, if it does not fit there, at the nearest
   * place that it does**: beside it, or else the nearest of the habitat's cells.
   * So one found inside something is out of it. Nothing, with no
   * {@link WildHabitat.physics}.
   */
  private standClear(one: WildOne): void {
    const { physics } = this.habitat;
    if (!physics) return;
    const body = (one.body ??= new CrowdBody(physics, { radius: one.radius, height: Math.max(one.handle.height, one.radius * 2) }, `wild pet: ${one.displayName}`));
    body.setEnabled(true);
    const fits = (x: number, z: number, reach?: number): boolean => body.putDownIfRoom(this.originX + x, this.floorY, this.originZ + z, reach) !== null;
    if (!fits(one.x, one.z)) {
      const away = (cell: { readonly x: number; readonly z: number }): number => Math.hypot(cell.x - one.x, cell.z - one.z);
      if (![...this.cells].sort((a, b) => away(a) - away(b)).some((cell) => fits(cell.x, cell.z, 0))) {
        body.putDown(this.originX + one.x, this.floorY, this.originZ + one.z, 0);
      }
    }
    this.followBody(one);
  }

  /** It is where its body is: walked there, or pushed out of somebody's way. */
  private followBody(one: WildOne): void {
    if (!one.body) return;
    const { feet } = one.body;
    one.x = feet.x - this.originX;
    one.z = feet.z - this.originZ;
    one.handle.root.position.set(one.x, feet.y - this.floorY, one.z);
  }

  /**
   * **The roof's life while nobody watched, lived on her arrival** — what keeps
   * the promise in `Building.update` that she arrives to a roof that was
   * already going, now that nothing runs while it is not drawn.
   *
   * At most {@link catchUpSeconds} — long enough for an empty roof to fill
   * to its population — in steps of {@link CATCH_UP_STEP}, which no
   * creature can overshoot a destination in (`POTTER_SPEED × CATCH_UP_STEP` is
   * under `ARRIVE_RADIUS`). It runs on the first frame the roof is drawn,
   * which is behind the lift's iris, with her already standing at the lift:
   * so none is diving beside her.
   */
  private catchUp(elapsed: number): void {
    const owed = Math.min(this.unseen, catchUpSeconds(this.habitat.population()));
    this.unseen = 0;
    const steps = Math.ceil(owed / CATCH_UP_STEP);
    if (steps === 0) return;
    const dt = owed / steps;
    for (let i = 1; i <= steps; i += 1) this.liveFor(dt, elapsed - owed + i * dt);
  }

  /** One step of the roof's life: every creature, the burrows, the announcement's clock. */
  private liveFor(dt: number, elapsed: number): void {
    for (let i = this.live.length - 1; i >= 0; i -= 1) {
      const one = this.live[i];
      if (!one) continue;
      this.advance(one, dt, elapsed);
      if (one.phase === 'diving' && one.phaseAge >= DIVE_SECONDS) {
        this.remove(i);
      }
    }

    if (this.live.length < this.habitat.population()) {
      this.nextEmergence -= dt;
      if (this.nextEmergence <= 0) this.emerge();
    }

    this.updateAnnouncement(dt);
  }

  /**
   * One tap target per creature that is actually out.
   *
   * Built fresh on request, exactly as `Flowers.interactZones` is, and for a
   * stronger reason: these **move**. A cached zone would send her walking to
   * where a bunny was ten seconds ago, and `Selection.advancePending` re-reads
   * the zone by id on arrival precisely so that a thing that has moved is a
   * thing she has to tap again.
   *
   * One emerging or diving is deliberately left out — half in the ground is not
   * something to offer a chip over.
   *
   * **Its reach is her distance from the creature, with hysteresis**: the chip
   * comes up within {@link INVITE_OFFER_RADIUS} and stays until she is beyond
   * {@link INVITE_KEEP_RADIUS} — the zone's `standRadius` is whichever of the
   * two applies to it now, so `Selection` holds it exactly as long as this
   * says. Measured on the ground, from where she is to where it is.
   */
  interactZones(by?: Actor): InteractZone[] {
    const zones: InteractZone[] = [];
    // Asked for a child who is not player one, where every child is served: by her own distance.
    const other = by !== undefined && by.index > 0 && this.players !== null ? by : null;
    for (const one of this.live) {
      if (!this.about(one)) continue;
      let offered: boolean;
      if (other) {
        const { position } = other.player;
        const distance = Math.hypot(one.x - (position.x - this.originX), one.z - (position.z - this.originZ));
        offered = one.offeredToOther = distance <= (one.offeredToOther ? INVITE_KEEP_RADIUS : INVITE_OFFER_RADIUS);
      } else {
        const distance = Math.hypot(one.x - this.playerXZ.x, one.z - this.playerXZ.z);
        offered = one.offered = distance <= (one.offered ? INVITE_KEEP_RADIUS : INVITE_OFFER_RADIUS);
      }
      zones.push(
        pressZone(
          {
            id: `wildPet:${one.uid}`,
            label: one.displayName,
            // **World, not floor-local.** `World.interactZones` pools these
            // with the park's own and measures them against the player's world
            // position; a local coordinate here is a tap target on the wrong
            // castle. See `playerXZ` for what that cost.
            x: this.originX + one.x,
            // The height she must be at to be near it: its floor, as drawn (`floorY`).
            y: this.floorY,
            z: this.originZ + one.z,
            // Comfortably bigger than the creature, because it is moving and a
            // finger is not precise. Tapping *near* a bunny should select the
            // bunny.
            pickRadius: 1.5,
            standX: this.originX + one.x,
            standZ: this.originZ + one.z,
            // Near is enough: the scene walks her the rest of the way.
            standRadius: offered ? INVITE_KEEP_RADIUS : INVITE_OFFER_RADIUS,
            // Being near one is enough to be offered it, whatever else is
            // about: a bench's or a cabinet's chip does not hide the creature's.
            // Tapping the other thing still selects it.
            selectRank: 1,
            highlight: { object: one.handle.root },
            // Whoever asks, it is hers: only where the floor has been handed every child.
            ...(this.players ? { everyone: true as const } : {}),
          },
          (by) => this.ask(one, by),
          'paw',
          INVITE_LABEL,
        ),
      );
    }
    return zones;
  }

  /**
   * Sizes the announcement on screen, in world units that come out the same
   * number of pixels at any camera distance — the TEXT/UI-SCALE rule, and the
   * whole reason {@link SpeechBubble} wants a camera rather than a scale.
   *
   * Called from `update` rather than exposed for `Game` to remember, the same
   * way `Hotel` drives its receptionist's bubble. One frame of camera lag on a
   * line of text nobody is reading mid-turn is not worth a second wiring point
   * that a future system can forget to call.
   */
  private sizeAnnouncement(): void {
    const one = this.announcing;
    if (!one || this.announceLeft <= 0) return;
    this.bubble.anchorAt(one.x, this.petTop + 0.5, one.z);
    this.bubble.updateScreenSize(this.camera);
  }

  dispose(): void {
    for (const one of this.live) {
      one.body?.dispose();
      one.handle.dispose?.();
      one.handle.root.removeFromParent();
    }
    this.live.length = 0;
    this.bubble.dispose?.();
  }

  // ------------------------------------------------------------- internals

  private advance(one: WildOne, dt: number, elapsed: number): void {
    one.phaseAge += dt;
    one.handle.update?.(dt, elapsed);

    if (one.phase === 'emerging') {
      const t = Math.min(1, one.phaseAge / EMERGE_SECONDS);
      // Rises out of the hole rather than fading in: a creature that pops up is
      // a creature that came from somewhere.
      one.handle.root.position.y = (t - 1) * this.petTop;
      if (t >= 1) {
        one.handle.root.position.y = 0;
        this.standClear(one);
        this.beginRoaming(one);
      }
      return;
    }

    if (one.phase === 'diving') {
      const t = Math.min(1, one.phaseAge / DIVE_SECONDS);
      one.handle.root.position.y = -t * this.petTop;
      return;
    }

    one.age += dt;
    this.step(one, dt);

    if (one.phase === 'roaming') {
      // Only *then* may it think about going home — and only from far enough
      // away that she is not walking up to it. See SAFE_DIVE_RANGE.
      if (one.age > one.patience && this.playerDistance(one) > SAFE_DIVE_RANGE) {
        const home = this.burrowAwayFrom(one);
        if (home) {
          one.phase = 'leaving';
          one.phaseAge = 0;
          one.target = home;
          one.destX = home.x;
          one.destZ = home.z;
        } else one.patience = one.age + HOME_AGAIN_SECONDS;
      }
      return;
    }

    // Leaving: heading for a hole, but it may still be turned back.
    const target = one.target;
    if (!target) {
      this.beginRoaming(one);
      return;
    }
    if (this.playerDistance(one) <= SAFE_DIVE_RANGE) {
      // She has come up while it was on its way home, so it stays: that is what
      // makes the promise in the class doc real, not just the dive being gated.
      this.beginRoaming(one);
      return;
    }
    if (Math.hypot(one.x - target.x, one.z - target.z) <= ARRIVE_RADIUS) {
      one.phase = 'diving';
      one.phaseAge = 0;
      one.body?.dispose();
      one.body = null;
    }
  }

  /** Potters towards where it is going, and stops now and then: to look at her, if she is near. */
  private step(one: WildOne, dt: number): void {
    this.followBody(one);
    if (this.onStage(one, one.radius + OFF_STAGE_BY)) {
      // Off the scene's floor to the nearest place it can walk to; then it stands and looks on.
      if (!one.asideTo) {
        one.asideTo = this.offStageFrom(one);
        one.destX = one.asideTo.x;
        one.destZ = one.asideTo.z;
      }
      one.speed = OFF_STAGE_SPEED;
      one.spurt = 2 * dt;
    } else if (one.asideTo) {
      one.asideTo = null;
      one.heldUpAside = 0;
      one.speed = 0;
      one.spurt = this.rng.range(PAUSE_SECONDS[0], PAUSE_SECONDS[1]);
    }
    one.spurt -= dt;
    if (one.spurt <= 0) {
      const stopped = one.speed === 0;
      one.speed = stopped ? POTTER_SPEED : 0;
      const range = stopped ? POTTER_SECONDS : PAUSE_SECONDS;
      one.spurt = this.rng.range(range[0], range[1]);
    }
    if (one.speed === 0) {
      if (this.playerDistance(one) <= INVITE_KEEP_RADIUS) {
        const her = this.nearestChild(one.x, one.z);
        one.yaw = turnTowards(one.yaw, Math.atan2(her.x - one.x, her.z - one.z), LOOK_TURN * dt);
        one.handle.root.rotation.y = one.yaw;
      }
      one.handle.setWalkPhase(one.walkPhase, 0);
      one.body?.walk(0, 0, dt);
      return;
    }

    const dx = one.destX - one.x;
    const dz = one.destZ - one.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= ARRIVE_RADIUS) {
      if (one.phase === 'roaming') this.chooseDestination(one);
      return;
    }

    const move = Math.min(distance, one.speed * dt);
    if (one.body && dt > 0) {
      const pace = move / dt / distance;
      const { x, z } = one;
      one.body.walk(dx * pace, dz * pace, dt);
      this.followBody(one);
      one.heldUp = Math.hypot(one.x - x, one.z - z) < move / 2 ? one.heldUp + dt : 0;
      if (one.heldUp >= (one.asideTo ? HELD_UP_ASIDE_SECONDS : HELD_UP_SECONDS)) {
        one.heldUp = 0;
        if (one.asideTo) {
          one.asideTo = null;
          one.heldUpAside += 1;
        }
        if (one.phase === 'leaving') one.patience = one.age + HOME_AGAIN_SECONDS;
        this.beginRoaming(one);
      }
    } else if (!one.body) {
      one.x += (dx / distance) * move;
      one.z += (dz / distance) * move;
    }
    one.yaw = Math.atan2(dx, dz);

    one.walkPhase = (one.walkPhase + (one.speed / 2) * dt) % 1;
    one.handle.setWalkPhase(one.walkPhase, POTTER_STRIDE);
    one.handle.root.position.set(one.x, one.handle.root.position.y, one.z);
    one.handle.root.rotation.y = one.yaw;
  }

  /**
   * Picks somewhere to go, anywhere it can walk straight to.
   *
   * Candidates are real meadow cells, so a creature can never decide to stand
   * on the paving, on the trampoline, or through a bench: the meadow is the one
   * definition of where the grass is and this asks it rather than re-deriving
   * it (`roofMeadow.ts`).
   *
   * Sampling a handful keeps this O(1) per decision on a list of a few hundred.
   */
  private chooseDestination(one: WildOne): void {
    for (let i = 0; i < 6; i += 1) {
      const cell = this.rng.pick(this.cells);
      if (!cell || !this.canRun(one, cell)) continue;
      one.destX = cell.x;
      one.destZ = cell.z;
      return;
    }
  }

  /** Whether it may run straight from where it stands to `to`: its body can, and the habitat does not mind. */
  private canRun(one: WildOne, to: { readonly x: number; readonly z: number }): boolean {
    if (one.body && !walksStraight(one.body, { x: this.originX + to.x, y: one.body.feet.y, z: this.originZ + to.z })) return false;
    if (this.crossesStage(one, to, one.radius)) return false;
    return this.habitat.clearRun?.(one.x, one.z, to.x, to.z, one.radius) ?? true;
  }

  private beginRoaming(one: WildOne): void {
    one.phase = 'roaming';
    one.phaseAge = 0;
    one.target = null;
    this.chooseDestination(one);
  }

  /** How far the nearest child is from it. */
  private playerDistance(one: WildOne): number {
    const her = this.nearestChild(one.x, one.z);
    return Math.hypot(one.x - her.x, one.z - her.z);
  }

  /**
   * The nearest burrow it can walk straight to that is **not** the one it is
   * standing on, so "dives into a different one" is true by construction.
   *
   * The first version of this never returned anything at all:
   *
   * ```ts
   * let bestDistance = -1;
   * …
   * if (distance > bestDistance) continue;   // every distance > -1
   * ```
   *
   * — so it `continue`d on every burrow and handed back `null` forever. The
   * creature could therefore never enter `leaving`, never dive, and never make
   * room for the next one: with a population cap of four (`ROOF_POPULATION`), the
   * roof filled up with four animals within the first fifteen seconds and then
   * stayed **completely static for the rest of the session**. Half of the
   * feature — "dives into a different one and is removed, new ones emerge" —
   * simply did not run.
   *
   * Nothing on screen said so: four wild pets roaming a meadow is exactly what
   * it is supposed to look like, and it takes a minute of standing still to
   * notice that they are the same four. It was found by deliberately deleting
   * the dive gate and watching the test that guards it **stay green** — the
   * mutation could not fail a test whose subject was already dead code. The
   * measurement that settled it: 200 simulated seconds with the player 200 m
   * away produced 4 creatures and **0 departures**.
   */
  private burrowAwayFrom(one: WildOne): Burrow | null {
    let best: Burrow | null = null;
    let bestDistance = Infinity;
    for (const burrow of this.burrows) {
      const distance = Math.hypot(one.x - burrow.x, one.z - burrow.z);
      // Anything it is practically standing on is "the one it came out of".
      // Burrows are at least `BURROW_MIN_SPACING` (4 m) apart even where the
      // meadow had to crowd them, so this can only ever exclude the hole
      // underfoot and never the one it is being sent to.
      if (distance < 2) continue;
      if (distance < bestDistance && this.canRun(one, burrow)) {
        bestDistance = distance;
        best = burrow;
      }
    }
    return best;
  }

  private emerge(wanted?: PetKind): void {
    const kind = wanted ?? this.rng.pick(this.habitat.kinds);
    if (!kind) return;
    const burrowless = this.habitat.burrows === null;
    // Not up through a scene's floor: with no other hole it tries again next frame.
    const holes = this.stage ? this.burrows.filter((hole) => !this.onStage(hole, 1)) : this.burrows;
    if (!burrowless && holes.length === 0) return;
    const burrow = burrowless ? null : this.rng.pick(holes);

    const handle = kind === 'ripika' ? createRipika({ palette: WILD_RIPIKA_PALETTE }) : createPet(kind);
    const displayName = kind === 'ripika' ? 'RiPika' : (createPetName(kind) ?? kind);
    const radius = planRadius(kind, handle);
    dressForSeason(`pet.${kind}`, handle);
    // No hole to come out of: it is simply there, somewhere it may stand and
    // not right at her feet. Nowhere like that (yet) and it tries again soon.
    const start = burrow ?? this.standingStart(radius);
    if (!start) {
      handle.dispose?.();
      this.nextEmergence = this.rng.range(RESPAWN_DELAY[0], RESPAWN_DELAY[1]);
      return;
    }

    this.minted += 1;
    const one: WildOne = {
      uid: `${kind}#${this.minted}`,
      kind,
      handle,
      displayName,
      phase: 'emerging',
      phaseAge: 0,
      age: 0,
      patience: this.rng.range(TIME_ABOVE_GROUND[0], TIME_ABOVE_GROUND[1]),
      x: start.x,
      z: start.z,
      yaw: this.rng.range(0, Math.PI * 2),
      destX: start.x,
      destZ: start.z,
      target: null,
      speed: 0,
      spurt: 0,
      walkPhase: 0,
      radius,
      offered: false,
      offeredToOther: false,
      body: null,
      heldUp: 0,
      asideTo: null,
      heldUpAside: 0,
    };
    handle.root.position.set(one.x, burrowless ? 0 : -this.petTop, one.z);
    handle.root.rotation.y = one.yaw;
    this.root.add(handle.root);
    this.live.push(one);
    if (burrowless) {
      this.standClear(one);
      this.beginRoaming(one);
    }

    this.announce(one);
    this.nextEmergence = this.rng.range(RESPAWN_DELAY[0], RESPAWN_DELAY[1]);
  }

  /**
   * Somewhere a burrowless creature may simply be standing: a cell it may stand
   * on (a run of no length is the habitat's own "may it stand here?") and at
   * least {@link STANDING_START_AWAY} from her, so it never appears at her feet.
   */
  private standingStart(radius: number): { readonly x: number; readonly z: number } | null {
    for (let i = 0; i < 24; i += 1) {
      const cell = this.rng.pick(this.cells);
      if (!cell) return null;
      const her = this.nearestChild(cell.x, cell.z);
      if (Math.hypot(cell.x - her.x, cell.z - her.z) < STANDING_START_AWAY || this.onStage(cell, radius)) continue;
      if (this.habitat.clearRun && !this.habitat.clearRun(cell.x, cell.z, cell.x, cell.z, radius)) continue;
      return cell;
    }
    return null;
  }

  /**
   * Its hello, as it appears.
   *
   * **One line, replacing the last.** Several can surface within a few seconds
   * of each other, and three bubbles a child has to read is three she reads
   * none of. One shared bubble that hops to whichever animal most recently
   * appeared says the same thing and always points at something on screen.
   *
   * The name comes from the creature's own `displayName`, so Trilla is Trilla
   * and there is no second table of names to drift.
   */
  private announce(one: WildOne): void {
    this.announcing = one;
    this.announceLeft = ANNOUNCE_SECONDS;
    this.bubble.identity.item = `wildPet:${one.uid}`;
    this.bubble.setText(helloFrom(one.displayName));
  }

  private updateAnnouncement(dt: number): void {
    if (this.announceLeft <= 0) return;
    this.announceLeft -= dt;
    const one = this.announcing;
    // It can join her or dive while its hello is still up.
    if (this.announceLeft <= 0 || !one || !this.live.includes(one)) {
      this.announceLeft = 0;
      this.announcing = null;
      this.bubble.setText(null);
    }
  }

  /**
   * **She pressed "Invite to join".** The animal is let go of here, body and
   * all: the scene has it from now on, and it is hers. Another comes up in a few
   * seconds, always.
   *
   * **Only one that is still out**: a second press can reach this for the same
   * creature before the next frame looks again, and on a slow frame it once made
   * two Keeb-Kerbs of one (#871).
   */
  private ask(one: WildOne, by?: Actor): void {
    if (!this.about(one)) return;
    const spec = shopItem(CATALOGUE_FOR_KIND[one.kind]);
    if (!spec) return;
    // The scene finds her and it room to stand: its body is not in the way of that.
    one.body?.setEnabled(false);
    // A child who is not player one: it joins her at once, into her own
    // things. The scene (it nods, and walks over) is `Game`'s, and is player
    // one's until that serves every child.
    const store = by !== undefined && by.index > 0 ? by.store : null;
    if (store || !this.invite) {
      (store ?? gameStore).invitePet(spec);
      (store ?? gameStore).petArrived();
      one.handle.root.removeFromParent();
      one.handle.dispose?.();
    } else if (!this.invite({ spec, handle: one.handle })) {
      one.body?.setEnabled(true);
      return;
    }
    one.body?.dispose();
    this.live.splice(this.live.indexOf(one), 1);
    this.nextEmergence = Math.min(this.nextEmergence, this.rng.range(RESPAWN_DELAY[0], RESPAWN_DELAY[1]));
  }

  /** Out, and not half in the ground: one she can walk up to and ask. */
  private about(one: WildOne): boolean {
    return one.phase !== 'emerging' && one.phase !== 'diving' && this.live.includes(one);
  }

  /** `kind` out beside (x, z), world metres, now: the `/invite` link, and the checks. Null if none can be. */
  bringOut(kind: PetKind, x: number, z: number): { readonly x: number; readonly z: number } | null {
    if (!this.inhabited) return null;
    let one = this.live.find((each) => each.kind === kind);
    if (!one) {
      this.emerge(kind);
      one = this.live.find((each) => each.kind === kind);
    }
    if (!one) return null;
    const nearest = this.cells
      .filter((cell) => this.canRun(one, cell) || !this.habitat.clearRun)
      .map((cell) => ({ cell, away: Math.hypot(cell.x + this.originX - x, cell.z + this.originZ - z) }))
      .sort((a, b) => a.away - b.away)[0];
    if (nearest) {
      one.x = nearest.cell.x;
      one.z = nearest.cell.z;
    }
    one.phase = 'roaming';
    one.phaseAge = 0;
    one.age = 0;
    one.speed = 0;
    one.spurt = 60;
    one.handle.root.position.set(one.x, 0, one.z);
    this.readFloor();
    this.standClear(one);
    return { x: this.originX + one.x, z: this.originZ + one.z };
  }

  private remove(index: number): void {
    const one = this.live[index];
    if (!one) return;
    one.body?.dispose();
    one.handle.root.removeFromParent();
    one.handle.dispose?.();
    this.live.splice(index, 1);
  }
}

/** How far from her a burrowless creature may first be standing, metres. */
const STANDING_START_AWAY = 4;

/** How many phases of a full-speed stride {@link planRadius} poses a creature in. */
const REACH_PHASES = 16;

/** Each kind's {@link planRadius}, measured the first time one emerges: every one of a kind is the same body. */
const planRadii = new Map<PetKind, number>();

/**
 * **How far from its own axis any of a creature reaches, standing or running
 * flat out**: the largest `hypot(x, z)` over its drawn points (`visiblePoints`:
 * skin applied, ink outlines included), at rest and at {@link REACH_PHASES}
 * phases of a stride at a full run (`setWalkPhase(phase, 1)`, the speed
 * a pet could run at). A run kept this far off a cabinet keeps every arm
 * and ear off it whichever way it faces and however it runs.
 *
 * It was half the wider side of its rest box: 0.617 m for Keeb-Kerb, whose arm
 * reaches 0.666 m from its axis at rest and 0.693 m mid-run, so a run could
 * put an arm about 5.6 cm into a cabinet face (review of #801).
 */
function planRadius(kind: PetKind, handle: CreatureHandle): number {
  const known = planRadii.get(kind);
  if (known !== undefined) return known;
  let reach = 0;
  const measure = (): void =>
    visiblePoints(handle.root, (point) => {
      reach = Math.max(reach, Math.hypot(point.x, point.z));
    });
  measure();
  for (let i = 0; i < REACH_PHASES; i += 1) {
    handle.setWalkPhase(i / REACH_PHASES, 1);
    measure();
  }
  handle.setWalkPhase(0, 0);
  planRadii.set(kind, reach);
  return reach;
}

/** The display name a species answers to, from the one place that knows. */
function createPetName(kind: PetKind): string | null {
  const spec = shopItem(CATALOGUE_FOR_KIND[kind]);
  return spec?.displayName ?? null;
}
