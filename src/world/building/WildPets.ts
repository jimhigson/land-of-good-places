import { Group, Vector3 } from 'three';
import { Rng } from '../../core/mathUtils';
import { PLAYER_MAX_SPEED } from '../../core/constants';
import { createPet, PET_RENDER_HEIGHT, type PetKind } from '../../art/models/pets';
import { dressForSeason } from '../../art/models/petClothes';
import { createRipika, WILD_RIPIKA_PALETTE } from '../../art/models/ripika';
import type { CreatureHandle } from '../../art/style/asset';
import { visiblePoints } from '../../art/style/measure';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { ManagedLabel } from '../../ui/LabelManager';
import { PALETTE } from '../../core/palette';
import type { IsoCamera } from '../../core/IsoCamera';
import type { FrameContext } from '../../core/types';
import { pressZone, type InteractZone } from '../interact';
import { shopItem } from './shops/catalogue';
import { AXOLOTL_PET } from './shops/axolotlPet';
import { KEEB_KERB_PET } from './shops/keebKerbPet';
import { gameStore } from '../../state';
import type { Burrow } from './roofMeadow';

/**
 * **Wild pets in the roof garden's long grass** (issue #406).
 *
 * Jim, 30 August 2026: *"there should be wild animals of the same kinds as you
 * can have for pets roaming in the long grass. It should be possible to catch
 * them, which makes them your pet."*
 *
 * The roof has been reported sparse three times, and answered twice with more
 * scenery — after which QA's verdict was *"more objects is closer than a
 * garden"*, and #403's engineer, having halved the floor plate, still called it
 * *"a flat lilac plain with benches"*. Scenery is not the answer. **Something
 * alive that runs away from you** is a reason to cross the roof, and catching
 * one is a reason to come back.
 *
 * ## One definition, all the way through
 *
 * A wild bunny is `createPet('bunny')` — the identical factory the shop pen,
 * the parade and the hotel bed use. Catching one grants that species' own
 * catalogue entry, so **the pet she catches is the pet she owns**, not a
 * lookalike built from a second description. That rule is why `petBlob.ts`
 * exists to be deleted, and it is the most-cited bug class in this repo.
 *
 * The one creature with a wild *variant* is RiPika, and even she is not an
 * exception: she is the same `createRipika()` with a different
 * {@link WILD_RIPIKA_PALETTE} passed to it — one option on one function, not a
 * second body. Without that a caught wild RiPika would be a second identical
 * yellow mouse trailing the one every player already starts with, which reads
 * as a bug however legal it is.
 *
 * ## Burrows, and why the population never empties or fills
 *
 * A creature pops out of a burrow, roams for a while, then crosses to a
 * **different** burrow and is gone. New ones emerge behind it. The roof is
 * never empty on a second visit and never silts up with animals nobody caught
 * — the same self-cleaning shape `world/Flowers.ts` uses for the meadow, which
 * is the system this one is modelled on throughout.
 *
 * ## The chase, and why she cannot lose
 *
 * Jim: *"no failure except you have to catch it and they scamper away quite
 * quickly with speeds not being constant and also run away from the player at
 * something like 80% chance when choosing their next destination."*
 *
 * So the difficulty is the chase and there is no fail state. Three things make
 * that literally true rather than nominally:
 *
 * 1. **Its average speed is under half hers.** {@link BURST_SPEED} is 6.5 m/s
 *    against her {@link PLAYER_MAX_SPEED} of 7.4 — genuinely quick, and quicker
 *    than she is for a second at a time — but it bursts, cruises and *stops*,
 *    averaging around 3.4. She closes on it every time she gives chase, without
 *    ever having to sprint.
 * 2. **The 80% is spent at destination-choice time, not per frame.** It is a
 *    property of where it decides to go, not a force shoving it away from her,
 *    so it sometimes doubles back across her path — which is where a
 *    six-year-old gets her opening. A per-frame flee force would be an
 *    unwinnable wall.
 * 3. **It never begins a dive while she is within {@link SAFE_DIVE_RANGE}.**
 *    While she is chasing, it cannot leave. Closing distance is *always*
 *    progress, so the one way the chase could genuinely be lost — the thing
 *    vanishing down a hole just as she arrives — cannot happen.
 *
 * ## Catching it: near is enough (Jim, 20 December 2026)
 *
 * *"It is too difficult to catch the wild pets. The option to catch them only
 * appears occasionally, and when tapping it on a phone, it is usually too
 * late. It should be much easier so that any time you are near one you have
 * the option to catch it, and so long as you are quite close, your player
 * moves quickly towards it and catches it."*
 *
 * It was a 2.2 m reach on a creature that bolts at 6.5 m/s: the chip came up
 * for a fraction of a second at a time, and a press that arrived after the
 * creature had moved on walked her to where it *had* been and did nothing. So:
 *
 * 1. **"Catch it!" is up whenever she is near one** — within
 *    {@link CATCH_OFFER_RADIUS} on the ground, and held until it is beyond
 *    {@link CATCH_KEEP_RADIUS}, so it does not flicker at the edge. It
 *    outranks the things round it (`selectRank`), so being near a creature is
 *    enough on its own; the nearest one is offered (`Selection.pickNearby`'s
 *    own hysteresis between two).
 * 2. **Pressing it always catches.** The creature stops and turns to look at
 *    her, and she runs to it at her full walk ({@link CatchRun}, `Game`'s, on her
 *    ordinary walk with her hands off the controls); she has it the moment she
 *    is within {@link GRAB_RADIUS}, or when the run ends however it ends, or
 *    after {@link CHASE_SECONDS} at the most. No outcome of a press near one is
 *    "nothing happened".
 * 3. **A press a moment late still counts** — `lateTapSeconds` on the zone,
 *    which `ui/ActionChips.ts` honours: a chip that has just faded is still
 *    the creature it was showing for half a second.
 *
 * It is still a chase — they surface, bolt and wander off — but the chase is
 * getting near, not the last centimetre or a tap timed to the frame.
 */

/**
 * **How `WildPets` runs her to a creature she pressed "Catch it!" on** —
 * `Game`'s, installed on {@link WildPets.catchRun}, because the walk is
 * `TapNavigator`'s and this class is given only a camera.
 *
 * Absent (the unit tests, which have no player), a press catches at once: the
 * run is how a catch *looks*, never whether it happens.
 */
export interface CatchRun {
  /**
   * Run her to (x, z), world metres, on the floor she is standing on, at her
   * full tap-walk speed and with her hands off the controls until it ends. `done` is told
   * once, however it ends. False if no run could start (she is riding, or the
   * game is already walking her somewhere), and then `done` is never told.
   */
  start(x: number, z: number, done: () => void): boolean;
  /** Ends the run where she stands — she is there. Only ever called while one of ours is going. */
  stop(): void;
}

/**
 * How near she must come for "Catch it!" to come up, metres on the ground,
 * from her to the creature. Jim: *"any time you are near one"* — about a
 * dozen of her strides, a comfortable "that one!" distance on a phone.
 */
export const CATCH_OFFER_RADIUS = 7;

/**
 * How far she may then be before it goes again: further than
 * {@link CATCH_OFFER_RADIUS}, so a creature trotting about at the edge of her
 * reach does not blink the chip on and off. Inside {@link SAFE_DIVE_RANGE},
 * so a creature whose chip is up never goes down a hole.
 */
export const CATCH_KEEP_RADIUS = 8.5;

/**
 * Centre to centre, how near the run has to bring her for it to be hers —
 * her body (`PLAYER_RADIUS`, 0.62 m) touching a pet's, give or take. She
 * catches it as she reaches it rather than having to stop on top of it.
 */
const GRAB_RADIUS = 1.3;

/**
 * The longest a run may take before she has it anyway. A run of
 * {@link CATCH_KEEP_RADIUS} at her 7.4 m/s walk is about a second; this is the
 * backstop for a run that something knee-high has slowed, so a press near
 * one never ends in nothing.
 */
export const CHASE_SECONDS = 2;

/**
 * Seconds a "Catch it!" that has just gone still catches the creature it was
 * showing for — the tap that was already on its way down when it faded.
 */
export const LATE_TAP_SECONDS = 0.5;

/**
 * Top speed of a bolt, in m/s, against the player's {@link PLAYER_MAX_SPEED}
 * of 7.4.
 *
 * Deliberately *just* under her walk. Faster than her and the chase is
 * unwinnable without sprinting; much slower and it is not a chase. At 6.5 it
 * outruns her for the length of a burst and then has to stop, which is what
 * "scamper away quite quickly" feels like from behind.
 */
const BURST_SPEED = 6.5;

/** Speed between bursts. A trot, not a stroll. */
const CRUISE_SPEED = 3;

/** Seconds a burst lasts, and how long it rests afterwards. The rest is what
 *  makes the average (~3.4 m/s) less than half her walk, and it is also the
 *  moment a child actually catches up. */
const BURST_SECONDS = [0.5, 1.1] as const;
const PAUSE_SECONDS = [0.45, 1.3] as const;

/** Chance that a newly chosen destination is one that takes it *away* from
 *  her. Jim's number, and spent here — once, when it decides — rather than
 *  every frame. */
const FLEE_CHANCE = 0.8;

/** It will not go down a hole while she is this close. See the class doc — this
 *  is what makes "she cannot fail" true rather than nearly true. Never less
 *  than {@link CATCH_KEEP_RADIUS}: a creature with its chip up stays out. */
const SAFE_DIVE_RANGE = 9;

/** Seconds it must be above ground before it may even think about leaving, so
 *  a creature can never surface and vanish before she has crossed the roof. */
const TIME_ABOVE_GROUND = [35, 60] as const;

/** Seconds between one leaving (or being caught) and the next surfacing. */
const RESPAWN_DELAY = [3, 6] as const;

/** Seconds before the first one surfaces on a roof nobody has lived yet. */
const FIRST_EMERGENCE = 1.5;

/** Seconds to climb out of / drop into a burrow. */
const EMERGE_SECONDS = 0.55;
const DIVE_SECONDS = 0.45;

/** How long the "a wild X appears!" line stays up. */
export const ANNOUNCE_SECONDS = 4;

/** How far it may be from its destination and count as arrived. */
const ARRIVE_RADIUS = 0.8;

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
 * The kinds that roam, and which catalogue entry catching one grants.
 *
 * All of them — Jim ruled that Trilla and RiPika are in. The map is the only
 * place a wild creature is tied to an ownable thing, so there is exactly one
 * answer to "what do I get for catching this?".
 */
const CATALOGUE_FOR_KIND: Readonly<Record<PetKind, string>> = {
  bunny: 'pet.bunny',
  kitten: 'pet.kitten',
  mouse: 'pet.mouse',
  puff: 'pet.puff',
  // The wild one is a *different colourway of the same factory*, so it gets its
  // own catalogue entry — otherwise catching her would hand back the ordinary
  // yellow RiPika and the wild colour would be a lie the moment she joined the
  // parade.
  ripika: 'pet.ripikaWild',
  keebKerb: KEEB_KERB_PET.id,
  axolotl: AXOLOTL_PET.id,
};

/**
 * **Where wild ones live, and who.** The roof garden's long grass is one
 * habitat (`roofWildlife.ts`); the arcade's room is the other
 * (`world/arcade/wildKeebKerb.ts`). Everything about the chase — the bursts,
 * the 80% flee, the catch radius, "Catch it!" — is this class's, and is the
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
   * is a fair run (the meadow, which has nothing standing in it).
   */
  readonly clearRun?: (fromX: number, fromZ: number, toX: number, toZ: number, radius: number) => boolean;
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
  readonly patience: number;
  x: number;
  z: number;
  yaw: number;
  destX: number;
  destZ: number;
  /** The hole it is heading for, once it has decided to leave. */
  target: Burrow | null;
  /** Current speed, and how long the current burst/pause has left. */
  speed: number;
  spurt: number;
  walkPhase: number;
  /** How far any of it reaches from its axis, standing or bolting ({@link planRadius}): what a run must leave room for. */
  readonly radius: number;
  /** "Catch it!" is up over it: in {@link CATCH_OFFER_RADIUS}, and not yet out of {@link CATCH_KEEP_RADIUS}. */
  offered: boolean;
  /** She pressed "Catch it!" and is running to it: it stands still and watches her come. */
  held: boolean;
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
   * "a wild bunny appears!" — over the creature, and the same item as its
   * catch chip (`wildPet:<uid>`), so the two are never both drawn over it. It
   * is `speech`, below the chip: nobody pressed anything, and the chip is what
   * she needs to catch it.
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
  /**
   * How a press runs her to the creature — `Game` installs it; see
   * {@link CatchRun}. Null: a press catches at once.
   */
  catchRun: CatchRun | null = null;
  /**
   * **The height of the floor they run on, world metres** — where {@link root}
   * is drawn, read off the scene graph in {@link update}.
   *
   * It was `0`, written into every zone. The roof garden's floor stands at
   * `BUILDING_BASE_Y`, which follows the castle's footing and so the seed:
   * -6.82 m on the park this was measured on, with her standing at -6.81.
   * `Selection` drops any zone more than `ZONE_HEIGHT_TOLERANCE` (2.2 m) off
   * her height, so on such a seed "Catch it!" could never come up by being
   * near one at all, and a press from a tap walked her over and then found her
   * "out of reach" and did nothing. Only seeds whose castle stands near zero
   * height worked — "the option to catch them only appears occasionally".
   * The arcade's room is at 0, which is why Keeb-Kerb was always catchable.
   */
  private floorY = 0;
  /** The creature she is running to, and for how long. One at a time. */
  private chase: { readonly one: WildOne; age: number; running: boolean } | null = null;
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
   * - nothing ever fled, because it was fleeing a point a kilometre away,
   * - and the catch zone stood 1341.6 m from her, so the chip could not appear
   *   and **no creature could ever be caught**, which is the entire feature.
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

  /** How many are out right now, for the checks: the arcade's Keeb-Kerb is one, and none once caught. */
  get out(): readonly {
    readonly kind: PetKind;
    readonly uid: string;
    /** World metres. */
    readonly x: number;
    readonly z: number;
    readonly radius: number;
    /** How tall it stands, metres: its handle's own `height`. */
    readonly height: number;
  }[] {
    return this.live.map((one) => ({
      kind: one.kind,
      uid: one.uid,
      x: this.originX + one.x,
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
    // Where the floor they stand on is drawn — see `floorY`. A few parents up
    // to the scene, once a drawn frame.
    this.root.updateWorldMatrix(true, false);
    this.floorY = this.root.matrixWorld.elements[13] ?? 0;
    // World in, floor-local from here down. See `playerXZ`.
    this.playerXZ.set(
      context.playerPosition.x - this.originX,
      0,
      context.playerPosition.z - this.originZ,
    );
    if (this.unseen > 0) this.catchUp(context.elapsed);
    this.liveFor(context.dt, context.elapsed);
    this.followChase(context.dt);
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
    if (this.inhabited) this.unseen += dt;
    // She has left mid-run (a door, a ride): the one she was running to goes
    // back to its business rather than standing frozen until she returns.
    if (this.chase) this.endChase(false);
  }

  /**
   * **The roof's life while nobody watched, lived on her arrival** — what keeps
   * the promise in `Building.update` that she arrives to a roof that was
   * already going, now that nothing runs while it is not drawn.
   *
   * At most {@link catchUpSeconds} — long enough for an empty roof to fill
   * to its population — in steps of {@link CATCH_UP_STEP}, which no
   * creature can overshoot a destination in (`BURST_SPEED × CATCH_UP_STEP` is
   * under `ARRIVE_RADIUS`). It runs on the first frame the roof is drawn,
   * which is behind the lift's iris, with her already standing at the lift:
   * so the animals have been fleeing *her*, and none is diving beside her.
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
   * comes up within {@link CATCH_OFFER_RADIUS} and stays until she is beyond
   * {@link CATCH_KEEP_RADIUS} — the zone's `standRadius` is whichever of the
   * two applies to it now, so `Selection` holds it exactly as long as this
   * says. Measured on the ground, from where she is to where it is.
   */
  interactZones(): InteractZone[] {
    const zones: InteractZone[] = [];
    for (const one of this.live) {
      if (!this.catchable(one)) continue;
      one.offered = this.playerDistance(one) <= (one.offered ? CATCH_KEEP_RADIUS : CATCH_OFFER_RADIUS);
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
            // Near is enough: a press anywhere in here runs her to it and
            // catches it (`beginCatch`), so the chip may show anywhere in here.
            standRadius: one.offered ? CATCH_KEEP_RADIUS : CATCH_OFFER_RADIUS,
            // Being near one is enough to be offered it, whatever else is
            // about: a bench's or a cabinet's chip does not hide the creature's.
            // Tapping the other thing still selects it.
            selectRank: 1,
            lateTapSeconds: LATE_TAP_SECONDS,
            highlight: { object: one.handle.root },
          },
          () => this.beginCatch(one),
          'hand',
          'Catch it!',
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
    if (this.chase) this.endChase(false);
    for (const one of this.live) {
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
    if (one.held) {
      this.watchHer(one);
      return;
    }
    this.step(one, dt);

    if (one.phase === 'roaming') {
      // Only *then* may it think about going home — and only from far enough
      // away that she is not mid-chase. See SAFE_DIVE_RANGE.
      if (one.age > one.patience && this.playerDistance(one) > SAFE_DIVE_RANGE) {
        const home = this.burrowAwayFrom(one);
        if (home) {
          one.phase = 'leaving';
          one.phaseAge = 0;
          one.target = home;
          one.destX = home.x;
          one.destZ = home.z;
        }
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
      // She caught up while it was on its way home. It loses its nerve and
      // bolts back into the grass — which is the abort that makes the promise
      // in the class doc real, not just the dive itself being gated.
      this.beginRoaming(one);
      return;
    }
    if (Math.hypot(one.x - target.x, one.z - target.z) <= ARRIVE_RADIUS) {
      one.phase = 'diving';
      one.phaseAge = 0;
    }
  }

  /** Moves it toward its destination, in bursts, and turns it to face the way
   *  it is going. */
  private step(one: WildOne, dt: number): void {
    one.spurt -= dt;
    if (one.spurt <= 0) {
      // Alternates: a burst, then a rest. The rest is not a stop-and-think —
      // it still trots — but it is what puts the average under half her walk.
      const bursting = one.speed < BURST_SPEED;
      one.speed = bursting ? BURST_SPEED : CRUISE_SPEED;
      const range = bursting ? BURST_SECONDS : PAUSE_SECONDS;
      one.spurt = this.rng.range(range[0], range[1]);
    }

    const dx = one.destX - one.x;
    const dz = one.destZ - one.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= ARRIVE_RADIUS) {
      if (one.phase === 'roaming') this.chooseDestination(one);
      return;
    }

    const move = Math.min(distance, one.speed * dt);
    one.x += (dx / distance) * move;
    one.z += (dz / distance) * move;
    one.yaw = Math.atan2(dx, dz);

    one.walkPhase = (one.walkPhase + (one.speed / 2) * dt) % 1;
    one.handle.setWalkPhase(one.walkPhase, Math.min(1, one.speed / BURST_SPEED));
    one.handle.root.position.set(one.x, one.handle.root.position.y, one.z);
    one.handle.root.rotation.y = one.yaw;
  }

  /**
   * Picks somewhere to go — and this is where the 80% is spent.
   *
   * Candidates are real meadow cells, so a creature can never decide to stand
   * on the paving, on the trampoline, or through a bench: the meadow is the one
   * definition of where the grass is and this asks it rather than re-deriving
   * it (`roofMeadow.ts`).
   *
   * Sampling a handful and picking the best by the rule, rather than filtering
   * the whole meadow, keeps this O(1) per decision on a list of a few hundred.
   */
  private chooseDestination(one: WildOne): void {
    const away = this.rng.range(0, 1) < FLEE_CHANCE;
    const here = this.playerDistance(one);

    let best: { x: number; z: number } | null = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 6; i += 1) {
      const cell = this.rng.pick(this.cells);
      if (!cell) continue;
      if (!this.canRun(one, cell)) continue;
      const toPlayer = Math.hypot(cell.x - this.playerXZ.x, cell.z - this.playerXZ.z);
      // Away: prefer the candidate that puts the most distance between them.
      // Otherwise take the first thing sampled, so its wandering is genuinely
      // aimless one time in five and it sometimes crosses her path.
      const score = away ? toPlayer : 0;
      if (score > bestScore) {
        bestScore = score;
        best = cell;
      }
      if (!away) break;
    }
    if (!best) return;
    // Nowhere better than where it already is — don't freeze, just re-roll next
    // frame by aiming somewhere at random.
    if (away && bestScore < here) {
      const other = this.rng.pick(this.cells);
      if (other && this.canRun(one, other)) best = other;
    }
    one.destX = best.x;
    one.destZ = best.z;
  }

  /** Whether it may run straight from where it stands to `to` — the habitat's answer, or yes. */
  private canRun(one: WildOne, to: { readonly x: number; readonly z: number }): boolean {
    return this.habitat.clearRun?.(one.x, one.z, to.x, to.z, one.radius) ?? true;
  }

  private beginRoaming(one: WildOne): void {
    one.phase = 'roaming';
    one.phaseAge = 0;
    one.target = null;
    this.chooseDestination(one);
  }

  private playerDistance(one: WildOne): number {
    return Math.hypot(one.x - this.playerXZ.x, one.z - this.playerXZ.z);
  }

  /**
   * The nearest burrow that is **not** the one it is standing on, so "dives
   * into a different one" is true by construction.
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
      if (distance < bestDistance) {
        bestDistance = distance;
        best = burrow;
      }
    }
    return best;
  }

  private emerge(): void {
    const kind = this.rng.pick(this.habitat.kinds);
    if (!kind) return;
    const burrowless = this.habitat.burrows === null;
    const burrow = burrowless ? null : this.rng.pick(this.burrows);
    if (!burrowless && !burrow) return;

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
      speed: CRUISE_SPEED,
      spurt: 0,
      walkPhase: 0,
      radius,
      offered: false,
      held: false,
    };
    handle.root.position.set(one.x, burrowless ? 0 : -this.petTop, one.z);
    handle.root.rotation.y = one.yaw;
    this.root.add(handle.root);
    this.live.push(one);
    if (burrowless) this.beginRoaming(one);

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
      if (Math.hypot(cell.x - this.playerXZ.x, cell.z - this.playerXZ.z) < STANDING_START_AWAY) continue;
      if (this.habitat.clearRun && !this.habitat.clearRun(cell.x, cell.z, cell.x, cell.z, radius)) continue;
      return cell;
    }
    return null;
  }

  /**
   * *"a wild x appears!"* — Jim's wording, casing and exclamation mark.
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
    this.bubble.setText(`a wild ${one.displayName} appears!`);
  }

  private updateAnnouncement(dt: number): void {
    if (this.announceLeft <= 0) return;
    this.announceLeft -= dt;
    const one = this.announcing;
    // It can be caught or dive while its own announcement is still up.
    if (this.announceLeft <= 0 || !one || !this.live.includes(one)) {
      this.announceLeft = 0;
      this.announcing = null;
      this.bubble.setText(null);
    }
  }

  /**
   * She caught it. It becomes hers, and the roof starts growing another.
   *
   * `grantFree` rather than `buy`: this cost nothing and came out of the grass,
   * which is exactly what `collectFlower` already does for a picked flower.
   * It arrives **following her**, so it falls straight in behind her and she can see
   * what she just did — the whole reward is the animal now following her.
   *
   * **Only one that is still out.** A "Catch it!" pressed in the frame after a
   * catch reaches this again for the same creature: when the catch runs as she
   * arrives (`Selection.advancePending`), the selection still holds the
   * creature's zone, and its chip is still drawn, until the next frame looks
   * again. On a slow frame a second press lands there, and it saved two
   * Keeb-Kerbs from one catch (#871). So the guard sits on the one function that
   * does the catching, as `Flowers.tryInteract`'s does on the picking, rather
   * than only on the ways in.
   */
  /**
   * **She pressed "Catch it!"** — so it is hers, by one way or another, and
   * none of them is "nothing happened".
   *
   * Already beside it, or with nobody to run her ({@link catchRun} absent):
   * caught now. Otherwise it stops where it is and turns to watch her
   * ({@link watchHer}) while she runs to it — so the run aims at where it
   * *is*, which is where it stays — and {@link followChase} catches it as she
   * reaches it. A second press while she is running is the same press again.
   */
  private beginCatch(one: WildOne): void {
    if (!this.catchable(one) || this.chase) return;
    const run = this.catchRun;
    if (!run || this.playerDistance(one) <= GRAB_RADIUS) {
      this.catchOne(one);
      return;
    }
    const chase = { one, age: 0, running: true };
    this.chase = chase;
    one.held = true;
    const started = run.start(this.originX + one.x, this.originZ + one.z, () => {
      if (this.chase !== chase) return;
      chase.running = false;
      // The run is over however it ended — there, stuck on something
      // knee-high, or cut short by the game. She pressed it near one, so it
      // is hers; only if she has plainly gone (a door, a ride) is it not.
      this.endChase(this.playerDistance(one) <= CATCH_KEEP_RADIUS + GRAB_RADIUS);
    });
    if (!started) {
      // Nothing could run her there (she is riding, or already being walked):
      // the press still catches it.
      chase.running = false;
      this.endChase(true);
    }
  }

  /** Each drawn frame of a run: she has it once she reaches it, or after {@link CHASE_SECONDS} at the most. */
  private followChase(dt: number): void {
    const chase = this.chase;
    if (!chase) return;
    chase.age += dt;
    if (!this.live.includes(chase.one)) {
      this.endChase(false);
      return;
    }
    if (this.playerDistance(chase.one) <= GRAB_RADIUS || chase.age >= CHASE_SECONDS) this.endChase(true);
  }

  /** The run is over: caught, or let go to run about again. Stops her if she is still running. */
  private endChase(caught: boolean): void {
    const chase = this.chase;
    if (!chase) return;
    // Cleared first: stopping her tells the run's `done`, which must find
    // nothing left to end.
    this.chase = null;
    chase.one.held = false;
    if (chase.running) this.catchRun?.stop();
    if (caught) this.catchOne(chase.one);
    else if (this.live.includes(chase.one)) this.beginRoaming(chase.one);
  }

  /** Stands still and turns to her as she comes — the "pauses" half of "it cannot get away". */
  private watchHer(one: WildOne): void {
    one.yaw = Math.atan2(this.playerXZ.x - one.x, this.playerXZ.z - one.z);
    one.handle.root.rotation.y = one.yaw;
    one.handle.setWalkPhase(one.walkPhase, 0);
  }

  private catchOne(one: WildOne): void {
    if (!this.catchable(one)) return;
    const spec = shopItem(CATALOGUE_FOR_KIND[one.kind]);
    if (spec) gameStore.catchWildPet(spec);

    const index = this.live.indexOf(one);
    if (index >= 0) this.remove(index);
    // Another one is a few seconds away, always. A roof that empties because
    // she was good at catching would punish her for it.
    this.nextEmergence = Math.min(
      this.nextEmergence,
      this.rng.range(RESPAWN_DELAY[0], RESPAWN_DELAY[1]),
    );
  }

  /**
   * Out, and not half in the ground: the one answer to what a "Catch it!" is
   * offered on ({@link interactZones}) and what a press on it may catch
   * ({@link catchOne}).
   */
  private catchable(one: WildOne): boolean {
    return one.phase !== 'emerging' && one.phase !== 'diving' && this.live.includes(one);
  }

  private remove(index: number): void {
    const one = this.live[index];
    if (!one) return;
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
 * phases of a stride at full bolt (`setWalkPhase(phase, 1)`, the speed
 * `step` poses a bolt at). A run kept this far off a cabinet keeps every arm
 * and ear off it whichever way it faces and however it runs.
 *
 * It was half the wider side of its rest box: 0.617 m for Keeb-Kerb, whose arm
 * reaches 0.666 m from its axis at rest and 0.693 m mid-bolt, so a run could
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
