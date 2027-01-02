import { Group, Vector3, type Object3D } from 'three';
import { angleDelta, clamp, damp, Rng } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { gameStore } from '../../state/store';
import { discoverSecret } from '../../state/secrets';
import { createFaceLife, type FaceLife } from '../../art/style/faceLife';
import { SpritePuffs } from '../../art/effects/spritePuffs';
import {
  createLibraryDragon,
  createLibraryDragonNest,
  DRAGON_BELLY_REST_GLOW,
  type DragonHandle,
  type DragonNestHandle,
} from '../../art/models/libraryCreatures';
import { measureTop } from '../measuredTop';
import { LIBRARY_LINES } from './libraryLines';
import { ARRIVE_RADIUS } from '../../entities/TapNavigator';
import { DragonsBook } from './DragonsBook';
import { LIBRARY_DRAGON_NEST, LIBRARY_DRAGON_STAND, LIBRARY_DRAGONS_BOOK_STAND, type LocalPoint } from './layout';
import { DRAGON_FRIEND_SECRET, DRAGON_REACH_RADIUS, DRAGON_STAND_RADIUS, DRAGON_ZONE_ID } from './roomIds';
import type { Solid } from '../../physics/Physics';
import { posedFootprint, sweep, type BoxFootprint, type LibraryProps } from './props';

/**
 * **The baby dragon on its nest of books** (#719, plan Step 13) — Jim, 13
 * October 2026: *"a secret door behind a bookshelf into a hidden room where a
 * baby dragon hoards books (nest, warm glow puff, a new Cute-o-dex entry)"*.
 *
 * In the secret den's far corner (`LIBRARY_DRAGON_NEST`), turned to face the
 * doorway and the camera: the Artist's nest (`library.glb`'s `dragonNest-*`,
 * a soft pink pad ringed by fat books) and, sitting on its pad, the mint baby
 * dragon (`dragon-*`, assembled by `libraryCreatures.ts`). Built under the
 * den's root, so it shows only while the den does.
 *
 * ## Solid, in its own shape
 *
 * Anything drawn is solid, and since PR #722 a solid is one 3D body with its
 * real top (Jim, 17 Oct 2026: *"anything should be jumpable with no special
 * 'floor' being marked to make it so"*). So the nest and the dragon are two
 * solids, each its own drawing (#891, `Physics.solid`, a hull):
 *
 * - **the nest** — its drawn ring of books, to their measured top (0.19 m: a
 *   step she could take).
 * - **the dragon** — as it is drawn at rest in the nest. It stays where it
 *   sits; only its head, tail and breath move, so it is a still solid rather
 *   than a mover. Its footprint over every pose it takes (its head turned
 *   either way, its tail flicked, its breath drawn in: {@link posedFootprint})
 *   is what is held clear of every stand spot. Whether a jump can stand on it
 *   is what its drawing's top says, measured by `check:library`'s CREATURES.
 *
 * The dragon's body covers the nest's middle and comes within a stride of
 * every point of its rim, so a child who steps up onto the books is pushed
 * back off them by the dragon: she walks up to it and bumps into it.
 *
 * ## Alive
 *
 * It breathes (`body.scale`), blinks (`createFaceLife`), flicks its tail every
 * five to nine seconds, and — while she is in the den within
 * {@link DRAGON_LOOK_RADIUS} — turns its head to look at her, with a small
 * nod, happy to see her. Every nine to fourteen seconds, and whenever she says
 * hi, it **puffs**: its face goes round-mouthed, its cream belly glows warm
 * (the belly's own emissive, `DRAGON_BELLY_REST_GLOW` up by
 * {@link DRAGON_PUFF_GLOW} and back), and four warm sprites rise from its
 * mouth. No `PointLight` — the library's budget is eight of eight.
 *
 * ## Meeting it
 *
 * The first frame of a visit that she is in the den, with the secret shelf
 * open, within {@link DRAGON_MEET_RADIUS} of the nest: the **Dragon friend**
 * card (`secret.babyDragon`, idempotent), a hello — *"Oh, a visitor for me!"*
 * the first time ever, *"Hello again, friend!"* after — and a puff. **Say
 * hi!** ({@link sayHi}) puffs, answers with the next of its three lines, and
 * awards the card too, so the card is never further than the chip.

 *
 * ## Its long book
 *
 * It guards one very long book ({@link DragonsBook}). When she reads it the
 * dragon curls up and listens ({@link listen}), there on the paused park behind
 * the pages; when she shuts it, it says so, and whatever fell out of the story
 * is on the floor.
 */

/** The dragon's own seeded stream: its breath's phase, its tail's and its puffs' timing, its sprites' scatter. */
export const LIBRARY_DRAGON_SEED = 0x0b00d1;

/** **"Say hi!"**'s reach from the nest's middle, metres — `roomIds.ts` owns it (the building asks it before the room is here). */
export { DRAGON_REACH_RADIUS };

/**
 * Within this of the nest's middle, in the den with the shelf open, she has
 * met the dragon — **the chip's own reach, one owner**: wherever "Say hi!" can
 * be up the hello has already come, never after it.
 */
export const DRAGON_MEET_RADIUS = DRAGON_REACH_RADIUS;

/** The zone's reach, for `Library.ts`'s Say hi zone — `roomIds.ts`'s. */
export { DRAGON_STAND_RADIUS };

{
  const stand = Math.hypot(LIBRARY_DRAGON_STAND.x - LIBRARY_DRAGON_NEST.x, LIBRARY_DRAGON_STAND.z - LIBRARY_DRAGON_NEST.z);
  if (stand + ARRIVE_RADIUS > DRAGON_REACH_RADIUS) {
    throw new Error(`LibraryDen: the dragon's stand is ${stand.toFixed(2)} m from the nest; with a tapped walk's ${ARRIVE_RADIUS} m arrival it can land her outside the chip's ${DRAGON_REACH_RADIUS} m reach`);
  }
}
/**
 * **Whether she is close enough to meet the baby dragon** — asked by the
 * meeting ({@link LibraryDen.update}): in the den, the secret shelf landed
 * open, within {@link DRAGON_MEET_RADIUS} of the nest's middle — the "Say
 * hi!" chip's own reach, so the chip is never up before the meeting. `her` is
 * room-local.
 */
export function dragonCanMeet(her: LocalPoint | null, inDen: boolean, open: boolean): boolean {
  return her !== null && inDen && open && Math.hypot(her.x - LIBRARY_DRAGON_NEST.x, her.z - LIBRARY_DRAGON_NEST.z) <= DRAGON_MEET_RADIUS;
}

/** Within this, in the den, it turns its head to watch her and is happy to see her. */
export const DRAGON_LOOK_RADIUS = 3;
/**
 * How far its head turns either way (radians), and the half-life it turns
 * with. Far enough to look straight at her on its stand: the nest faces 45°
 * and `LIBRARY_DRAGON_STAND` is due east of it, a turn of π/4 (0.785) — at
 * 0.6 it looked 11° past her shoulder the whole time she said hi (the Step-13
 * re-review). The pose sweep measures its body across the whole range.
 */
export const DRAGON_HEAD_TURN_LIMIT = 0.8;
const DRAGON_HEAD_HALF_LIFE = 0.12;
/** The small nod while it watches her: this much (radians), at this rate (radians a second). */
export const DRAGON_NOD = 0.05;
const DRAGON_NOD_RATE = 2.2;

/** A puff lasts this long (seconds): the round mouth, the belly's glow up and back, the sprites rising. */
export const DRAGON_PUFF_SECONDS = 1.2;
/** How far the belly's warm emissive rises over its rest at the puff's height. */
export const DRAGON_PUFF_GLOW = 1.0;
/** Warm sprites per puff, from a pool of this many, this big. */
export const DRAGON_PUFF_SPRITES = 4;
const DRAGON_PUFF_POOL = 10;
const DRAGON_PUFF_SCALE = 0.3;
/** Between idle puffs, seconds: drawn from the dragon's stream each time. */
export const DRAGON_IDLE_PUFF_MIN = 9;
export const DRAGON_IDLE_PUFF_MAX = 14;

/** The tail flick: every five to nine seconds, one wag of this much either way (radians) over this long. */
export const DRAGON_TAIL_FLICK = 0.25;
export const DRAGON_TAIL_FLICK_SECONDS = 0.8;
const DRAGON_TAIL_FLICK_MIN = 5;
const DRAGON_TAIL_FLICK_MAX = 9;

/** Breathing: `body.scale` sways by this share, at this rate (radians a second) — the owl's own shape of breath. */
export const DRAGON_BREATH_DEPTH = 0.03;
const DRAGON_BREATH_RATE = 1.7;

/** Curled up, listening: its head down and turned, its body low, its tail round. */
const DRAGON_CURL = { nod: 0.42, turn: -0.35, tail: -0.5, low: 0.12 } as const;
/** Within this of the book's stand it tells her what it is guarding, once a visit, this long after its hello. */
const DRAGON_GUARDS_WITHIN = 1.4;
const DRAGON_GUARDS_AFTER = 4;

/** Its words' bubble hangs this far over the top of its horns. */
const DRAGON_BUBBLE_OVER = 0.85;
/** How many head turns across its range its body is measured over: every 0.15 rad of the 1.2 (see the constructor). */
const POSE_TURN_STEPS = 9;

/** Its Say hi zone's id — `roomIds.ts`'s. */
export { DRAGON_ZONE_ID };

/** The Cute-o-dex card for meeting it — `roomIds.ts`'s. */
export { DRAGON_FRIEND_SECRET };

/** The two solids' names — what `LIBRARY_CHECK_REMOVE` takes out by. */
export const DRAGON_SOLID = 'the baby dragon';
export const DRAGON_NEST_SOLID = "the dragon's nest of books";

export class LibraryDen {
  /** The nest and the dragon on it, one group at the nest's spot, turned to its facing — under the den's root. */
  readonly group = new Group();
  readonly nest: DragonNestHandle;
  readonly dragon: DragonHandle;
  /** The nest's footprint: a disc of its drawn reach (its `props.disc` id). */
  readonly nestRadius: number;
  /** The nest's measured top over the den's floor — where a foot on its books would rest. */
  readonly nestTop: number;
  /** The dragon's body: a box over every pose it is drawn in, room-local, and its solid (as drawn at rest, #891). */
  readonly dragonFootprint: BoxFootprint;
  readonly dragonSolid: Solid;
  /** The nest's solid, as drawn (#891). */
  readonly nestSolid: Solid;
  /** The top of the dragon's body over the den's floor (its horns), and how much of it a foot could stand on. */
  readonly dragonTop: number;
  readonly dragonTopHalf: number;
  /** The long book it guards. */
  readonly longBook: DragonsBook;
  /** The warm sprites a puff sends up, in the den's frame. */
  readonly puffs: SpritePuffs;

  private readonly say: (line: string) => void;
  private readonly rng = new Rng(LIBRARY_DRAGON_SEED);
  private readonly face: FaceLife;
  private readonly breathPhase: number;
  private readonly tailRest: number;
  private readonly scratch = new Vector3();
  private readonly denRoot: Object3D;
  /** Seconds to the next idle puff, and how much of the puff showing now is left. */
  private puffIn: number;
  private puffFor = 0;
  private puffCount = 0;
  /** Seconds to the next tail flick, and how much of the one going is left. */
  private tailIn: number;
  private tailFor = 0;
  /** Which of its "Say hi!" answers is next. */
  private hiNext = 0;
  /** Met on this visit already (the hello is once a visit). */
  private met = false;
  /** She is reading the long book, and it is listening. */
  private listening = false;
  private afterNext = 0;
  /** Seconds since its hello, and whether it has said what it guards. */
  private sinceHello = 0;
  private toldHer = false;

  /**
   * The nest and the dragon at `LIBRARY_DRAGON_NEST`, both solid through
   * `props` (so both footprints are held clear of every stand spot), under
   * `denRoot`. `say` puts a line in the Library's creature bubble over it.
   */
  constructor(denRoot: Group, props: LibraryProps, say: (line: string) => void) {
    this.denRoot = denRoot;
    this.say = say;
    const spot = LIBRARY_DRAGON_NEST;
    this.nest = createLibraryDragonNest();
    this.dragon = createLibraryDragon();
    this.tailRest = this.dragon.tail.rotation.y;
    this.breathPhase = this.rng.range(0, Math.PI * 2);
    this.puffIn = this.rng.range(DRAGON_IDLE_PUFF_MIN, DRAGON_IDLE_PUFF_MAX);
    this.tailIn = this.rng.range(DRAGON_TAIL_FLICK_MIN, DRAGON_TAIL_FLICK_MAX);

    // Measured before anything is moved or hidden: the nest's top and reach,
    // and the dragon's own top and how wide a foot could stand on it.
    const nestTop = measureTop(this.nest.root);
    const dragonTop = measureTop(this.dragon.root);
    this.nestRadius = this.nest.radius;
    this.nestTop = nestTop.top;
    this.dragonTopHalf = dragonTop.topHalf;

    // The dragon's body covers it in every pose it is drawn in: the head
    // turned anywhere across its range and nodding, the tail anywhere across
    // its flick, the breath drawn in (its widest). The turn is sampled every
    // 0.15 rad, not only at its ends: a point to the side of the head's pivot
    // (a horn) is furthest out part-way round, never at either end.
    const { head, tail, body } = this.dragon;
    const poses: (() => void)[] = [];
    for (const turn of sweep(-DRAGON_HEAD_TURN_LIMIT, DRAGON_HEAD_TURN_LIMIT, POSE_TURN_STEPS)) {
      for (const nod of sweep(-DRAGON_NOD, DRAGON_NOD, 3)) {
        for (const flick of sweep(-DRAGON_TAIL_FLICK, DRAGON_TAIL_FLICK, 3)) {
          poses.push(() => {
            head.rotation.set(nod, turn, 0);
            tail.rotation.y = this.tailRest + flick;
            this.breathe(DRAGON_BREATH_DEPTH);
          });
        }
      }
    }
    poses.push(() => this.curl());
    const posed = posedFootprint(this.dragon.root, poses, spot, spot.facing);
    this.dragonFootprint = posed;
    // Its top over every pose too: a horn on a nodding head stands higher than at rest.
    this.dragonTop = this.nest.padTop + Math.max(dragonTop.top, posed.top);
    head.rotation.set(0, 0, 0);
    tail.rotation.y = this.tailRest;
    body.scale.set(1, 1, 1);

    this.group.name = 'library.den.dragonAndNest';
    this.group.position.set(spot.x, 0, spot.z);
    this.group.rotation.y = (spot.facing * Math.PI) / 180; // flat-ok: room-local yaw in the library's own flat space at (-600, -600), off the sphere
    this.dragon.root.position.y = this.nest.padTop;
    this.group.add(this.nest.root, this.dragon.root);
    denRoot.add(this.group);

    // Two footprints, each held clear of every stand spot (see the class doc).
    props.disc(DRAGON_NEST_SOLID, spot.x, spot.z, this.nestRadius, this.nestTop);
    props.box(DRAGON_SOLID, this.dragonFootprint, this.dragonTop, this.dragonTopHalf);
    // Solid as drawn (#891): the nest, and the dragon at rest in it. It stays
    // where it is; only its head, tail and breath move, so it is solid where
    // it sits rather than a mover.
    this.nestSolid = props.drawn(DRAGON_NEST_SOLID, this.nest.root, 'hull');
    this.dragonSolid = props.drawn(DRAGON_SOLID, this.dragon.root, 'hull');

    this.longBook = new DragonsBook(denRoot, props);

    this.puffs = new SpritePuffs(denRoot, DRAGON_PUFF_POOL, PALETTE.fairyWarm, DRAGON_PUFF_SCALE);
    this.face = createFaceLife((expression) => this.dragon.setExpression(expression));
  }

  // --------------------------------------------------------------- state

  /** Puffing now: the round mouth, the belly glowing, the sprites rising. */
  get puffing(): boolean {
    return this.puffFor > 0;
  }

  /** How many puffs since it was built — idle ones and hellos alike. */
  get puffsSoFar(): number {
    return this.puffCount;
  }

  /** The belly's warm glow now: `DRAGON_BELLY_REST_GLOW` at rest, up to {@link DRAGON_PUFF_GLOW} more at a puff's height. */
  get bellyGlow(): number {
    return this.dragon.belly.emissiveIntensity;
  }

  /** Its head's turn now, radians from straight ahead: positive toward its own +X (its left, as it faces you). */
  get headTurn(): number {
    return this.dragon.head.rotation.y;
  }

  /** Has it said hello on this visit? */
  get metThisVisit(): boolean {
    return this.met;
  }

  /** Where its bubble hangs, room-local: over the top of its horns. */
  get bubbleAt(): { readonly x: number; readonly y: number; readonly z: number } {
    return { x: LIBRARY_DRAGON_NEST.x, y: this.dragonTop + DRAGON_BUBBLE_OVER, z: LIBRARY_DRAGON_NEST.z };
  }

  // --------------------------------------------------------------- visits

  /**
   * She has left the library: a puff in progress settles, and on her next
   * visit it says hello again the first time she comes near — a visit is from
   * the park in to the park out, so a link typed from inside the room is not
   * a new one.
   */
  leave(): void {
    this.met = false;
    this.listening = false;
    this.sinceHello = 0;
    this.toldHer = false;
    this.puffFor = 0;
    this.dragon.belly.emissiveIntensity = DRAGON_BELLY_REST_GLOW;
  }

  // --------------------------------------------------------------- the press

  /**
   * **"Say hi!"** — it puffs, answers with the next of its three lines, and
   * the Dragon friend card is hers (idempotently: the meeting may have given
   * it already). Saying hi is meeting it, so no hello follows on this visit.
   */
  /** `store`: the child's who said it; player one's where none is named. */
  sayHi(store?: Parameters<typeof discoverSecret>[1]): void {
    discoverSecret(DRAGON_FRIEND_SECRET, store);
    this.met = true;
    const lines = LIBRARY_LINES.dragon.hi;
    const line = lines[this.hiNext % lines.length]!;
    this.hiNext += 1;
    this.say(line);
    this.puff();
  }

  /** She has opened the long book: it curls up at once, for the park stands still while she reads. */
  listen(): void {
    this.listening = true;
    this.toldHer = true;
    this.say(LIBRARY_LINES.dragon.listens);
    this.curl();
    this.face.update(0, 'happy');
  }

  private stopListening(): void {
    this.listening = false;
    const lines = LIBRARY_LINES.dragon.afterReading;
    if (this.longBook.gather()) this.say(LIBRARY_LINES.dragon.storyThing);
    else this.say(lines[this.afterNext++ % lines.length]!);
    this.puff();
  }

  private curl(): void {
    this.dragon.head.rotation.set(DRAGON_CURL.nod, DRAGON_CURL.turn, 0);
    this.dragon.tail.rotation.y = this.tailRest + DRAGON_CURL.tail;
    this.breathe(DRAGON_CURL.low);
  }

  // --------------------------------------------------------------- every frame

  /**
   * One frame, while the den is drawn. `her` is her room-local spot (null with
   * no child); `inDen` is `libraryDenContains` asked of it, and `open` whether
   * the secret shelf has landed open — the meeting wants both. `reading` is whether a book is open.
   */
  update(dt: number, elapsed: number, her: LocalPoint | null, inDen: boolean, open: boolean, reading = false): void {
    if (this.listening) {
      if (reading) return;
      this.stopListening();
    }
    const spot = LIBRARY_DRAGON_NEST;
    const distance = her ? Math.hypot(her.x - spot.x, her.z - spot.z) : Infinity;

    if (!this.met && dragonCanMeet(her, inDen, open)) this.meet();

    if (this.met && inDen) this.sinceHello += dt;
    if (!this.toldHer && her && this.sinceHello > DRAGON_GUARDS_AFTER) {
      const stand = LIBRARY_DRAGONS_BOOK_STAND;
      if (Math.hypot(her.x - stand.x, her.z - stand.z) < DRAGON_GUARDS_WITHIN) {
        this.toldHer = true;
        this.say(LIBRARY_LINES.dragon.guards);
      }
    }

    // The idle puff, and the one showing.
    this.puffIn -= dt;
    if (this.puffIn <= 0 && this.puffFor <= 0) this.puff();
    if (this.puffFor > 0) this.puffFor = Math.max(0, this.puffFor - dt);
    const u = this.puffFor > 0 ? 1 - this.puffFor / DRAGON_PUFF_SECONDS : 0;
    this.dragon.belly.emissiveIntensity = DRAGON_BELLY_REST_GLOW + (this.puffFor > 0 ? DRAGON_PUFF_GLOW * Math.sin(Math.PI * u) : 0);
    this.puffs.update(dt);

    // Breath, the face, the tail.
    this.breathe(Math.sin(elapsed * DRAGON_BREATH_RATE + this.breathPhase) * DRAGON_BREATH_DEPTH);
    const watching = inDen && distance <= DRAGON_LOOK_RADIUS;
    this.face.update(dt, this.puffFor > 0 ? 'surprised' : watching ? 'happy' : 'neutral');
    this.tailIn -= dt;
    if (this.tailIn <= 0) {
      this.tailFor = DRAGON_TAIL_FLICK_SECONDS;
      this.tailIn = this.rng.range(DRAGON_TAIL_FLICK_MIN, DRAGON_TAIL_FLICK_MAX);
    }
    if (this.tailFor > 0) {
      this.tailFor = Math.max(0, this.tailFor - dt);
      const t = 1 - this.tailFor / DRAGON_TAIL_FLICK_SECONDS;
      this.dragon.tail.rotation.y = this.tailRest + DRAGON_TAIL_FLICK * Math.sin(2 * Math.PI * t);
    } else {
      this.dragon.tail.rotation.y = this.tailRest;
    }

    // The head: toward her bearing from its own facing while she is near in
    // the den — `Player.facing`'s convention, which a positive `rotation.y`
    // shares (it turns the face from +Z toward +X) — with a small nod; else
    // straight ahead.
    let turn = 0;
    if (watching && her) {
      const yaw = (spot.facing * Math.PI) / 180;
      turn = clamp(angleDelta(yaw, Math.atan2(her.x - spot.x, her.z - spot.z)), -DRAGON_HEAD_TURN_LIMIT, DRAGON_HEAD_TURN_LIMIT);
    }
    const head = this.dragon.head;
    head.rotation.y = damp(head.rotation.y, turn, DRAGON_HEAD_HALF_LIFE, dt);
    head.rotation.x = damp(head.rotation.x, watching ? DRAGON_NOD * Math.sin(elapsed * DRAGON_NOD_RATE) : 0, DRAGON_HEAD_HALF_LIFE, dt);
  }

  // ------------------------------------------------------------ private

  /** The meeting: the card, a hello (the very first, or again), and a puff. */
  private meet(): void {
    this.met = true;
    const before = gameStore.get().collection[DRAGON_FRIEND_SECRET]?.discovered === true;
    discoverSecret(DRAGON_FRIEND_SECRET);
    this.say(before ? LIBRARY_LINES.dragon.hello : LIBRARY_LINES.dragon.firstHello);
    this.puff();
  }

  /** A puff: the round mouth and the belly's glow for {@link DRAGON_PUFF_SECONDS}, and warm sprites from its mouth, wherever its head is turned. */
  private puff(): void {
    this.puffFor = DRAGON_PUFF_SECONDS;
    this.puffCount += 1;
    this.puffIn = this.rng.range(DRAGON_IDLE_PUFF_MIN, DRAGON_IDLE_PUFF_MAX);
    const mouth = this.scratch.copy(this.dragon.mouthInHead);
    this.dragon.head.updateWorldMatrix(true, false);
    this.denRoot.updateWorldMatrix(true, false);
    this.denRoot.worldToLocal(this.dragon.head.localToWorld(mouth));
    this.puffs.puff(mouth.x, mouth.y, mouth.z, this.rng, DRAGON_PUFF_SPRITES);
  }

  /** The breath's share `b` on its body: wider and lower as it breathes in, the owl's own shape. */
  private breathe(b: number): void {
    this.dragon.body.scale.set(1 + 0.6 * b, 1 - b, 1 + 0.6 * b);
  }
}
