import { type Group, type PerspectiveCamera, Vector3 } from 'three';
import type { Parade } from '../../entities/parade/Parade';
import type { IsoCamera } from '../../core/IsoCamera';
import { CAMERA_FACING_YAW } from '../../core/constants';
import type { FrameContext } from '../../core/types';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { playYum } from '../../ui/chime';
import type { SpeechBubble } from '../../ui/SpeechBubble';
import type { BulbPicture } from '../BulbLight';
import type { OpenAreaPoint } from '../dismount';
import { highlightInstance, highlightObject } from '../highlight';
import type { Feet } from '../Footprints';
import type { KeeperFace } from '../KeeperFaces';
import { pressAction, takenChip, type InteractZone } from '../interact';
import { OwnSweep, PerPlayer, type Actor, type ParkPlayers } from '../players';
import { RideWind } from '../thrillRide/wind';
import { BUCKET, CHAIR, CHAIRS, FEED_SPOT, ZOO_KEEPER, gripAt, inWater, KEEPER_SPOT, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, penguinStandSpots, POOL, SLIDE, SLIDE_LOOK_SPOT, SLIDE_TOP_SPOT, toPicture, toRoom, type Spot } from './layout';
import type { PenguinPlace } from './PenguinHouse';
import { Drips } from './drips';
import { Feeding } from './feeding';
import { dressedAsPenguin, FishForHer, fishSnack } from './fishForHer';
import { IceSlide } from './iceSlide';
import { PetIceSlides } from './petSlides';
import { HallPrints, websOf } from './prints';
import { Penguins } from './Penguins';
import { furnishPenguinRoom, type PenguinRoomContent } from './room';
import { playFeedingBell, playPenguinSplash } from './sound';
import { Spray } from './spray';
import { PenguinStall } from './stall';
import { PAINT_SPOT, STALL_SPOT, SUIT_SPOT } from './stallPlan';
import { HallWater, WATER_MIDDLE } from './water';
import { ZooKeeper } from './ZooKeeper';

export { buildPenguinOutside } from './outside';

export interface PenguinHallDeps {
  readonly roomRoot: Group;
  readonly physics: Physics;
  /** For sizing what is said on the screen. */
  readonly camera: IsoCamera;
  /** The zoo keeper's. */
  readonly bubble: SpeechBubble;
  /** An iris of `player`'s is closing or opening: player one's, where none is named. */
  readonly changing: (player?: Player) => boolean;
  /** Whether `player` is in the hall. */
  readonly inside: (player: Player) => boolean;
  /** Her view to here at feeding time, and back on her with null. */
  readonly onWatch: (camera: PerspectiveCamera | null) => void;
  /** Offers her penguin face paint: the child whose chip it was. */
  readonly paint: (by?: Actor) => void;
  /** A selfie or a panel has the screen. */
  readonly screenIsTaken: () => boolean;
}

/** Feeding time: this long after she first comes in, and this long after the last one, seconds. It waits for her. */
const FIRST_FEED = 12;
const NEXT_FEED = 60;

/** What the zoo keeper says. */
const LINES = { time: 'Feeding time! Come and help!', here: 'Here you are!', done: 'Well done! They love you!', fish: 'Here, little penguin!' } as const;
const clearAt = new Vector3();
/** Asked this far over the snow, which is not itself in the way. */
const OFF_THE_FLOOR = 0.06;
/** Up off the snow, metres a second. */
const HAPPY_HOP = 3;
/** How far before a chair's middle she sits, metres: her legs hang down its front. */
const SITS_FORWARD = 0.36;
/** While she slides: how much further off the camera is, how much of her way round it goes with her, and how loud the wind is for her speed. */
const WHIZZ = { zoom: 0.85, hers: 0.35, wind: 1.5 } as const;
/** So far down it, metres, the bends are behind her. */
const OUT_OF_THE_BENDS = 28;
/** The places a link names. */
const NAMED: ReadonlyMap<string, PenguinPlace> = new Map([['slide', SLIDE_LOOK_SPOT], ['top', SLIDE_TOP_SPOT], ['stall', STALL_SPOT], ['keeper', KEEPER_SPOT]]);

interface Room {
  readonly content: PenguinRoomContent;
  readonly penguins: Penguins;
  readonly feeding: Feeding;
  readonly drips: Drips;
  readonly zooKeeper: ZooKeeper;
  readonly stall: PenguinStall;
  readonly fishForHer: FishForHer;
  readonly pool: HallWater;
  readonly prints: HallPrints;
  readonly petSlides: PetIceSlides;
  readonly spray: Spray;
  readonly webs: readonly { readonly at: Readonly<Vector3>; readonly feet: Feet }[];
}

/** One child in the hall: what of it is her own. Every child slides, sits and is blown about on her own. */
interface Guest {
  readonly actor: Actor;
  /** Her own way down the ice: two children can be on it at once. */
  readonly slide: IceSlide;
  /** The ice chair she is sitting on, or null. */
  seatedOn: number | null;
  readonly chairHolder: RideHolder;
  /** While she slides: her camera's zoom as it was, and how much of her way round it goes with her. */
  zoomBefore: number | null;
  follows: number;
  /** What her camera looks at while she slides, in the world; else null. */
  focus: Vector3 | null;
  readonly wind: RideWind;
  /** Where she is, in the picture's frame, as of this frame. */
  readonly her: { x: number; z: number };
  /** Where she and her pets tread, for the prints. */
  readonly walker: { at: Readonly<Vector3>; wheels: boolean };
  /** A child after player one: her own pets' turns on the ice, made when she first comes in with a line. Player one's are the room's. */
  petSlides: PetIceSlides | null;
  /** Her own view into the bucket's and home, in her own half (two players). */
  readonly sweep: OwnSweep;
}

/**
 * **All that goes on in the Penguin House's hall**, in the hall's own lazy chunk:
 * its penguins, its feeding time, its chairs, its slide and its keeper. The door
 * and who is on which side of it are `PenguinHouse.ts`'s, which is in the start.
 */
export class PenguinHall {
  /** For the park's one mirror. */
  readonly pool: HallWater;
  private readonly physics: Physics;
  private readonly roomRoot: Group;
  private readonly deps: PenguinHallDeps;
  private readonly bubble: SpeechBubble;
  private readonly room: Room;
  /** Every child in the park; which of them are in here is {@link PenguinHallDeps.inside}'s to say. */
  private players: ParkPlayers | null = null;
  private pets: Parade | null = null;
  private readonly guests = new PerPlayer<Guest>((actor) => this.guestOf(actor));
  /** The child throwing the fish: feeding time is one child's at a time, first come, first served. */
  private feederIs: Actor | null = null;
  /** Hers, when she is not player one: her half's camera and her buttons given back. */
  private feederLetsGo: (() => void) | null = null;
  /** The children in here this frame, player one first. */
  private readonly here: Guest[] = [];
  private readonly treading: { at: Readonly<Vector3>; wheels: boolean }[] = [];
  private readonly petsTreading: Readonly<Vector3>[] = [];
  private feedIn = FIRST_FEED;
  /** A link's: feeding time at once. */
  feedAtOnce = false;
  private readonly feeder: RideHolder = { holding: 'the fish bucket', letGo: () => this.stopFeeding(), companion: 'not a ride' };
  private feedZones: InteractZone[] | null = null;
  /** For how much longer the zoo keeper says it, seconds. */
  private bubbleFor = 0;
  private chairZones: InteractZone[] | null = null;

  constructor(deps: PenguinHallDeps) {
    this.deps = deps;
    this.physics = deps.physics;
    this.roomRoot = deps.roomRoot;
    this.bubble = deps.bubble;
    this.room = this.furnish();
    this.pool = this.room.pool;
  }

  private furnish(): Room {
    const content = furnishPenguinRoom({ roomRoot: this.roomRoot, physics: this.physics });
    const penguins = new Penguins(this.physics);
    this.roomRoot.add(penguins.root);
    const spray = new Spray();
    content.picture.add(spray.mesh);
    penguins.onSplash = (x, z, hard) => {
      playPenguinSplash(hard);
      spray.splash(x, -POOL.water, z, hard);
    };
    const feeding = new Feeding({ picture: content.picture, penguins, leave: () => this.stopFeeding() });
    feeding.setBucketFull(false);
    this.roomRoot.updateMatrixWorld(true);
    this.physics.solid(feeding.pail, 'hull', 'penguin house fish bucket');
    const { water } = content.parts;
    const pool = new HallWater(water, content.picture, penguins);
    const drips = new Drips(content.tops, pool, WATER_MIDDLE);
    const zooKeeper = new ZooKeeper();
    const stall = new PenguinStall(this.deps.paint);
    content.picture.add(drips.root, zooKeeper.root, stall.root, this.bubble.sprite);
    this.bubble.anchorAt(ZOO_KEEPER.x, zooKeeper.height + 0.25, ZOO_KEEPER.z);
    zooKeeper.root.updateMatrixWorld(true);
    this.physics.solid(zooKeeper.solid, 'hull', 'penguin house zoo keeper');
    stall.makeSolid(this.physics);
    const fishForHer = new FishForHer({
      picture: content.picture,
      keeper: zooKeeper,
      call: () => this.say(LINES.fish),
      clear: (at) => this.isClear(at),
      landed: ({ x, z }) => {
        if (inWater(x, z)) playPenguinSplash(0.2);
      },
      caught: () => this.gobble(),
      dressed: () => this.fishIsFor !== null && dressedAsPenguin(this.fishIsFor.store),
    });
    const prints = new HallPrints(this.roomRoot);
    const petSlides = new PetIceSlides(penguins, (x, z) => penguins.onSplash(x, z, 0.8));
    const webs = penguins.all.map(({ look }, i) => ({ at: penguins.feet[i]!, feet: websOf(look.tall) }));
    return { content, penguins, feeding, drips, zooKeeper, stall, fishForHer, pool, prints, petSlides, webs, spray };
  }

  // --------------------------------------------------------------- state

  /** Where its street lamps' light falls. */
  get lampLight(): BulbPicture {
    return this.room.content.lampLight;
  }

  get penguins(): Penguins {
    return this.room.penguins;
  }

  /** She is at the bucket, throwing fish. */
  get feeding(): boolean {
    return this.room.feeding.playing;
  }

  /** What she sees feeding time through. */
  get feedingCamera(): PerspectiveCamera {
    return this.room.feeding.camera;
  }

  /** `Game`'s word on player one's view. Another child's half is through the bucket's camera at once ({@link startFeeding}), and is not `Game`'s to say. */
  viewArrived(there: boolean): void {
    if (!this.feederLetsGo) this.room.feeding.arrived(there);
  }

  /** `player` is the child at the bucket. */
  fedBy(player: Player): boolean {
    return this.feeding && this.feederIs?.player === player;
  }

  mountUi(uiRoot: HTMLElement): void {
    this.room.feeding.mountUi(uiRoot);
  }

  /** The park's list of players: the hall is for every child of it who is in here. */
  attachPlayers(players: ParkPlayers | null): void {
    this.players = players;
  }

  private guestOf(actor: Actor): Guest {
    const guest: Guest = {
      actor,
      slide: new IceSlide(this.physics, (x, z) => this.room.penguins.onSplash(x, z, 1)),
      seatedOn: null,
      chairHolder: { holding: 'an ice chair', letGo: () => this.standUp(actor), companion: 'not a ride' },
      zoomBefore: null,
      follows: WHIZZ.hers,
      focus: null,
      wind: new RideWind(),
      her: { x: 0, z: 0 },
      walker: { at: actor.player.position, wheels: false },
      petSlides: null,
      sweep: new OwnSweep(actor),
    };
    return guest;
  }

  /** `by`, or player one where nobody is named (a check, calling it bare); null before anybody is in the park. */
  private who(by?: Actor | null): Actor | null {
    return by ?? (this.players?.any ? this.players.first : null);
  }

  attachParade(pets: Parade | null): void {
    this.pets = pets;
    this.room.petSlides.line = pets;
  }

  /** What a link says: `?at=slide` beside the slide, `?at=top` at the top of it, `?at=stall` at the stall, `?at=keeper` beside the zoo keeper, `?feeding=1` throwing them fish, or `?at=x,z&facing=deg` in the room's own metres. */
  askedFor(search: string): { readonly at: PenguinPlace | undefined; readonly feeding: boolean } {
    const params = new URLSearchParams(search);
    if (params.has('feeding')) return { at: FEED_SPOT, feeding: true };
    const raw = params.get('at');
    let at = raw === null ? undefined : NAMED.get(raw);
    if (raw !== null && !at) {
      const [x = NaN, z = NaN] = raw.split(',').map(Number);
      const facing = Number(params.get('facing') ?? NaN);
      if (Number.isFinite(x + z)) at = Number.isFinite(facing) ? { x, z, facing } : { x, z };
      else console.warn(`Land of Good Places: /penguin-house could not read at=${raw}; expected ${[...NAMED.keys()].join(', ')} or "x,z" in the room's own metres.`);
    }
    return { at, feeding: false };
  }

  interactZones(by?: Actor): InteractZone[] {
    // Nothing else is hers while she throws the fish; the other child has the rest of the hall.
    if (this.feeding && this.feederIs === this.who(by)) return [];
    this.chairZones ??= CHAIRS.map((_, which) => this.chairZone(this.room, which));
    const always = [...this.room.stall.zones, ...this.chairZones];
    if (this.feedIn > 0) return always;
    this.feedZones ??= [this.bucketZone(this.room.feeding), this.keeperZone(this.room.zooKeeper)];
    return [...this.feedZones, ...always];
  }

  /** The zoo keeper hands her the bucket: the same feeding time as the bucket on the snow. */
  private keeperZone(keeper: ZooKeeper): InteractZone {
    const at = toRoom(ZOO_KEEPER.x, ZOO_KEEPER.z);
    const stand = toRoom(ZOO_KEEPER.x - 0.3, ZOO_KEEPER.z + 1.5);
    return {
      id: 'penguins:keeper',
      label: 'The zoo keeper',
      x: PENGUIN_ORIGIN_X + at.x,
      y: PENGUIN_FLOOR_Y + 1,
      z: PENGUIN_ORIGIN_Z + at.z,
      pickRadius: 0.9,
      standX: PENGUIN_ORIGIN_X + stand.x,
      standZ: PENGUIN_ORIGIN_Z + stand.z,
      standRadius: 1.8,
      verb: 'Feed',
      highlight: highlightObject(keeper.root),
      // The bucket goes to whichever child asked for it.
      everyone: true,
      actions: (by) => {
        const asks = this.who(by);
        if (this.feeding) return this.feedingTaken();
        if (keeper.handing || !asks || asks.player.riding) return [];
        return pressAction('Feed them!', (by) => {
          const to = this.who(by);
          if (this.feeding || keeper.handing) return;
          this.say(LINES.here);
          keeper.handOver(() => this.startFeeding(to));
        }, 'fish');
      },
    };
  }

  // --------------------------------------------------------- the ice chairs

  /** A seat's shape in full, as the library's cushions have it (`Library.sitZones`). */
  private chairZone(room: Room, which: number): InteractZone {
    const chair = CHAIRS[which]!;
    const at = toRoom(chair.x, chair.z);
    const before = toRoom(chair.x + Math.sin(chair.turn) * (CHAIR.deep + 0.65), chair.z + Math.cos(chair.turn) * (CHAIR.deep + 0.65));
    return {
      id: `penguins:chair-${which}`,
      label: 'an ice chair',
      x: PENGUIN_ORIGIN_X + at.x,
      y: PENGUIN_FLOOR_Y + 0.6,
      z: PENGUIN_ORIGIN_Z + at.z,
      pickRadius: 0.8,
      standX: PENGUIN_ORIGIN_X + before.x,
      standZ: PENGUIN_ORIGIN_Z + before.z,
      standRadius: 1,
      selectableWhileRiding: true,
      verb: 'Sit',
      highlight: highlightInstance(room.content.chairs, which),
      // A chair is one child's: whoever sat down first.
      everyone: true,
      actions: (by) => {
        const asks = this.who(by);
        if (!asks) return [];
        if (this.guests.of(asks).seatedOn === which) return [{ id: 'get-up', label: 'Get up', run: (by) => this.standUp(this.who(by) ?? asks) }];
        if (asks.player.riding) return [];
        if (this.chairTaken(which)) return takenChip();
        return pressAction('Sit down', (by) => this.sit(which, this.who(by) ?? asks), 'seat');
      },
    };
  }

  /** Somebody is sitting on chair `which`. */
  private chairTaken(which: number): boolean {
    const players = this.players;
    if (!players) return false;
    for (const actor of players.all) if (this.guests.peek(actor)?.seatedOn === which) return true;
    return false;
  }

  /** Feeding time is the other child's just now: she is told so, plainly. */
  private feedingTaken(): ReturnType<typeof takenChip> {
    return takenChip('Taken', 'fish');
  }

  private sit(which: number, by: Actor): void {
    const { player } = by;
    const chair = CHAIRS[which];
    if (!chair || player.riding || this.deps.changing(player) || this.chairTaken(which)) return;
    const guest = this.guests.of(by);
    const at = toRoom(chair.x + Math.sin(chair.turn) * SITS_FORWARD, chair.z + Math.cos(chair.turn) * SITS_FORWARD);
    player.beginRide(guest.chairHolder);
    player.setRidePose(PENGUIN_ORIGIN_X + at.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + at.z, chair.turn + CAMERA_FACING_YAW);
    player.ridePosture = 'listening';
    guest.seatedOn = which;
  }

  private standUp(by: Actor): void {
    const guest = this.guests.peek(by);
    if (!guest) return;
    const { player } = by;
    const chair = guest.seatedOn === null ? undefined : CHAIRS[guest.seatedOn];
    guest.seatedOn = null;
    if (!chair || player.rideHolder !== guest.chairHolder) return;
    const out = CHAIR.deep + 0.65;
    const at = toRoom(chair.x + Math.sin(chair.turn) * out, chair.z + Math.cos(chair.turn) * out);
    player.endRide({ x: PENGUIN_ORIGIN_X + at.x, y: PENGUIN_FLOOR_Y, z: PENGUIN_ORIGIN_Z + at.z, facing: chair.turn + CAMERA_FACING_YAW });
  }

  // --------------------------------------------------------- the zoo keeper

  private say(line: string): void {
    this.bubble.identity.item = 'penguins:keeper';
    this.bubble.setText(line);
    this.bubbleFor = 1.6 + line.length * 0.07;
    this.room.zooKeeper.saying = line;
  }

  /** She could stand at a place in the picture's frame. */
  private isClear(at: Spot): boolean {
    const { x, z } = toRoom(at.x, at.z);
    const player = (this.fishIsFor ?? this.who())?.player;
    return player != null && player.fitsAt(clearAt.set(PENGUIN_ORIGIN_X + x, PENGUIN_FLOOR_Y + OFF_THE_FLOOR, PENGUIN_ORIGIN_Z + z));
  }

  /** The zoo keeper's fish: down in one, and a happy hop. */
  private gobble(): void {
    const player = this.fishIsFor?.player;
    if (!player) return;
    const { food, paint } = fishSnack();
    player.eating.have('fish', food, paint, () => {
      playYum();
      if (!player.riding && !player.isAirborne) player.launch(HAPPY_HOP);
    });
  }

  /** Dressed as a penguin, she is thrown a fish now and then; not while anything else has her. */
  private fishTime({ fishForHer }: Room, dt: number): void {
    if (this.feeding) {
      if (fishForHer.busy) fishForHer.clear();
      return;
    }
    // One fish at a time: it is for the child it was thrown to until it is gone, then for the first dressed as a penguin.
    if (!fishForHer.busy || !this.fishIsFor || !this.deps.inside(this.fishIsFor.player)) {
      if (fishForHer.busy) fishForHer.clear();
      this.fishIsFor = null;
      for (const guest of this.here) {
        if (dressedAsPenguin(guest.actor.store)) {
          this.fishIsFor = guest.actor;
          break;
        }
      }
    }
    const to = this.fishIsFor && this.guests.of(this.fishIsFor);
    if (!to) {
      fishForHer.update(dt, null);
      return;
    }
    const { player } = to.actor;
    // A panel or a selfie is asked of player one's screen alone: `Game` knows no other yet.
    const taken = to.actor.index === 0 ? this.deps.screenIsTaken() : (to.actor.screen?.controlsTaken ?? false);
    const free = !player.riding && !to.slide.going && !player.eating.active && !this.deps.changing(player) && !taken;
    fishForHer.update(dt, free ? { x: to.her.x, z: to.her.z, up: player.position.y - PENGUIN_FLOOR_Y } : null); // flat-ok: over the hall's own flat floor
  }
  /** Whom the zoo keeper's fish is for: a child dressed as a penguin. */
  private fishIsFor: Actor | null = null;

  private hush(): void {
    this.bubble.setText(null);
    this.bubbleFor = 0;
    this.room.zooKeeper.saying = null;
  }

  /** Where the keepers look. */
  get keeperFaces(): readonly KeeperFace[] {
    return (this.faces ??= [this.room.zooKeeper.face, this.room.stall.face]);
  }
  private faces: readonly KeeperFace[] | null = null;

  private bucketZone(feeding: Feeding): InteractZone {
    const at = toRoom(BUCKET.x, BUCKET.z);
    return {
      id: 'penguins:feed',
      label: 'Feeding time!',
      x: PENGUIN_ORIGIN_X + at.x,
      y: PENGUIN_FLOOR_Y + 0.5,
      z: PENGUIN_ORIGIN_Z + at.z,
      pickRadius: 0.8,
      standX: PENGUIN_ORIGIN_X + FEED_SPOT.x,
      standZ: PENGUIN_ORIGIN_Z + FEED_SPOT.z,
      standRadius: 2.2,
      verb: 'Feed',
      highlight: highlightObject(feeding.bucket),
      // The bucket is one child's at a time: whoever picked it up first.
      everyone: true,
      actions: () => (this.feeding ? this.feedingTaken() : pressAction('Feed them!', (by) => this.startFeeding(this.who(by)), 'fish')),
    };
  }

  // -------------------------------------------------------- feeding time

  startFeeding(by: Actor | null = this.who()): boolean {
    const { room } = this;
    const player = by?.player;
    if (!by || !player || player.riding || this.feeding || !this.deps.inside(player)) return false;
    this.feederIs = by;
    player.beginRide(this.feeder);
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    player.setRidePose(PENGUIN_ORIGIN_X + FEED_SPOT.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + FEED_SPOT.z, (FEED_SPOT.facing * Math.PI) / 180);
    room.feeding.start();
    this.hush();
    room.zooKeeper.hasBucket(false);
    room.content.snow.thin = true;
    // With two playing it is in her own half, whichever child she is: the other plays on in hers.
    const screen = by.index > 0 || this.players?.shared ? by.screen : null;
    if (!screen) {
      // One player: her view is `Game`'s, which sweeps it there.
      room.feeding.ownedBy(null);
      this.deps.onWatch(room.feeding.camera);
      return true;
    }
    // Her own half through the bucket's camera, and the words in her own pane. Player one works it as she
    // works every screen; another child with her own buttons.
    const other = by.index > 0;
    room.feeding.ownedBy(screen.overlay(), other);
    const give = other ? screen.takeControls({ press: () => room.feeding.throwToRing() }) : () => undefined;
    const { camera } = room.feeding;
    const { sweep } = this.guests.of(by);
    let letGo: (() => void) | null = null;
    this.feederLetsGo = () => {
      sweep.outOf(camera, !this.deps.inside(player) || (player.riding && player.rideHolder !== this.feeder));
      letGo?.();
      give();
    };
    // Her own view goes in, as one player's does, and the bucket's has her picture from there.
    sweep.into(camera, () => {
      letGo = screen.claimCamera({ camera });
      room.feeding.arrived(true);
    });
    return true;
  }

  /** All fed, or she has had enough: back on her own feet by the bucket. */
  private stopFeeding(): void {
    const { room } = this;
    if (!this.feeding) return;
    const player = this.feederIs?.player;
    const letsGo = this.feederLetsGo;
    this.feederIs = null;
    this.feederLetsGo = null;
    // Fed: the next time is a while off. Left early: it waits for her.
    const { won } = room.feeding.game;
    if (won) this.feedIn = NEXT_FEED;
    room.zooKeeper.hasBucket(true);
    room.content.snow.thin = false;
    room.feeding.stop();
    room.feeding.setBucketFull(this.feedIn <= 0);
    if (player?.rideHolder === this.feeder) player.endRide({ x: PENGUIN_ORIGIN_X + FEED_SPOT.x, y: PENGUIN_FLOOR_Y, z: PENGUIN_ORIGIN_Z + FEED_SPOT.z, facing: (FEED_SPOT.facing * Math.PI) / 180 });
    if (letsGo) letsGo();
    else this.deps.onWatch(null);
    room.feeding.ownedBy(null);
    if (won) this.say(LINES.done);
  }

  private feedingTime(room: Room, dt: number): void {
    if (this.feeding) {
      const feeder = this.feederIs;
      // She has gone out of the hall some other way (put down beside the other child): the bucket is free.
      if (!feeder || !this.deps.inside(feeder.player)) {
        this.stopFeeding();
        return;
      }
      // A child who is not player one works it with her own controls: her stick aims, her way-out keys stop.
      const controls = feeder.index > 0 ? feeder.controls : null;
      if (controls) {
        if (controls.justPressed('menu') || controls.justPressed('cancel')) {
          this.stopFeeding();
          return;
        }
        if (controls.moveAmount > 0.05) room.feeding.steerBy(controls.moveX, controls.moveY, dt);
      }
      if (!room.feeding.update(dt)) this.stopFeeding();
      return;
    }
    if (this.feedAtOnce && !this.deps.changing()) {
      this.feedAtOnce = false;
      this.feedIn = 0;
      room.feeding.setBucketFull(true);
      this.startFeeding();
      return;
    }
    if (this.feedIn <= 0) return;
    this.feedIn -= dt;
    if (this.feedIn > 0) return;
    room.feeding.setBucketFull(true);
    playFeedingBell();
    room.penguins.gather(true);
    this.say(LINES.time);
  }

  openArea(): OpenAreaPoint[] {
    return [...penguinStandSpots(), PAINT_SPOT, SUIT_SPOT].map((spot) => ({ x: PENGUIN_ORIGIN_X + spot.x, z: PENGUIN_ORIGIN_Z + spot.z }));
  }

  // --------------------------------------------------------------- a frame

  /** She has just come in. */
  settle(): void {
    this.room.penguins.settle();
  }

  /**
   * `player` is taken out of it: whatever she was at is over, and the ice is
   * no longer under her. The hall itself goes quiet when nobody is left.
   */
  leave(player: Player, last: boolean): void {
    const actor = this.players?.of(player) ?? null;
    if (actor) {
      if (this.feederIs === actor) this.stopFeeding();
      if (this.fishIsFor === actor) {
        this.room.fishForHer.clear();
        this.fishIsFor = null;
      }
      this.standUp(actor);
      const guest = this.guests.peek(actor);
      if (guest) this.calmDown(guest);
      guest?.sweep.cut();
      if (actor.index === 0) this.room.petSlides.callHome();
      else guest?.petSlides?.callHome();
    }
    player.grip = 1;
    if (!last) return;
    this.room.fishForHer.clear();
    this.hush();
    this.room.petSlides.callHome();
  }

  /** {@link leave} for player one, under the name it had when the hall kept one child. */
  empty(): void {
    const first = this.who();
    if (first) this.leave(first.player, true);
  }

  /** While anybody is in it: once a frame, for every child who is. */
  update(context: FrameContext): void {
    const players = this.players;
    if (!players) return;
    const { here, treading, petsTreading } = this;
    here.length = treading.length = petsTreading.length = 0;
    for (const actor of players.all) {
      const { player } = actor;
      if (!this.deps.inside(player)) continue;
      const guest = this.guests.of(actor);
      here.push(guest);
      guest.slide.update(context.dt, player, actor.store);
      guest.sweep.update(context.dt);
      const at = toPicture(player.position.x - PENGUIN_ORIGIN_X, player.position.z - PENGUIN_ORIGIN_Z);
      guest.her.x = at.x;
      guest.her.z = at.z;
      // flat-ok: over the hall's own flat floor. In the air she keeps the grip she left it with.
      if (!player.isAirborne) player.grip = gripAt(guest.her, player.position.y - PENGUIN_FLOOR_Y);
      if (!player.riding) {
        guest.walker.at = player.position;
        guest.walker.wheels = player.usesWheelchair;
        treading.push(guest.walker);
        // Every child's pets tread the frost; player one's are the hall's own line (`attachParade`).
        const pets = actor.parade ?? (actor.index === 0 ? this.pets : null);
        if (pets) for (const pet of pets.standing()) petsTreading.push(pet);
      }
      if (guest.seatedOn !== null) {
        if (!player.riding) guest.seatedOn = null;
        // Her own hop button gets her up: player one's is the frame's.
        else if ((actor.controls ?? (actor.index === 0 ? context.input : null))?.justPressed('jump')) this.standUp(actor);
      }
    }
    // What there is one of (the penguins' eyes, the drips, the snow machine) is for the first child in here.
    const lead = here[0];
    if (!lead) return;
    const her = lead.her;
    this.feedingTime(this.room, context.dt);
    this.fishTime(this.room, context.dt);
    const { petSlides } = this.room;
    // The pets that slide by themselves: each child's own line, while she is in here. Player one's is the room's.
    let sliding: { readonly along: number; readonly speed: number } | null = null;
    let pet: { readonly along: number; readonly speed: number } | null = null;
    for (const guest of here) {
      const { actor } = guest;
      sliding ??= guest.slide.going;
      const first = actor.index === 0;
      if (!first && !guest.petSlides && actor.parade) {
        guest.petSlides = new PetIceSlides(this.room.penguins, (x, z) => this.room.penguins.onSplash(x, z, 0.8), actor.index);
        guest.petSlides.line = actor.parade;
      }
      const theirs = first ? petSlides : guest.petSlides;
      if (!theirs) continue;
      theirs.update(context.dt, guest.her, !actor.player.riding && !(first && this.deps.changing()), guest.slide.going);
      pet ??= theirs.sliding;
    }
    this.room.penguins.update(context.dt, { ...her, slide: sliding ?? pet });
    this.whizz(this.room, context.dt);
    this.liven(this.room, context, her, lead.actor.player);
    this.room.prints.update(treading, petsTreading, this.room.webs);
  }

  /**
   * While she whizzes down the ice: chips of it fly, the wind rises, and the
   * camera stands a little further off and looks at the hill more than at her,
   * or it would go round and round with her.
   */
  private whizz({ spray, penguins }: Room, dt: number): void {
    spray.update(dt);
    for (const one of penguins.all) if (one.doing === 'slide') spray.chips(dt * 0.4, one.x, one.y, one.z, one.facing, one.speed);
    for (const guest of this.here) this.whizzOf(guest, spray, dt);
  }

  /** One child's way down: her own camera stands off and looks at the hill (player one's is the hall's; another child's is her own), her own wind. */
  private whizzOf(guest: Guest, spray: Spray, dt: number): void {
    const { going } = guest.slide;
    const { player } = guest.actor;
    const camera = guest.actor.index === 0 ? this.deps.camera : guest.actor.camera;
    if (going && guest.zoomBefore === null && camera) {
      guest.zoomBefore = camera.targetZoom;
      camera.setZoomTarget(guest.zoomBefore * WHIZZ.zoom);
      guest.wind.start();
      guest.follows = WHIZZ.hers;
    }
    if (!going) {
      this.calmDown(guest);
      return;
    }
    guest.wind.update(going.speed * WHIZZ.wind);
    spray.chips(dt, guest.her.x, player.position.y - PENGUIN_FLOOR_Y, guest.her.z, player.facing - Math.PI / 4, going.speed); // flat-ok: over the hall's own flat floor
    // From the hill in the bends to her at its foot.
    const k = going.along > OUT_OF_THE_BENDS ? 1 : WHIZZ.hers;
    guest.follows += (k - guest.follows) * Math.min(1, dt * 4);
    const middle = toRoom(SLIDE.x, SLIDE.z);
    const [x, z] = [PENGUIN_ORIGIN_X + middle.x, PENGUIN_ORIGIN_Z + middle.z];
    (guest.focus ??= player.position.clone()).set(x + (player.position.x - x) * guest.follows, player.position.y + 0.6, z + (player.position.z - z) * guest.follows); // flat-ok: as above
    // Player one's is claimed by the game (`slideFocus`); another child's own camera is told here, each frame she slides.
    if (guest.actor.index > 0) camera?.setFocusOverride(guest.focus);
  }
  /** Down, or out of the house: her camera is as it was, and the wind drops. */
  private calmDown(guest: Guest): void {
    if (guest.focus && guest.actor.index > 0) guest.actor.camera?.clearFocusOverride();
    guest.focus = null;
    if (guest.zoomBefore === null) return;
    (guest.actor.index === 0 ? this.deps.camera : guest.actor.camera)?.setZoomTarget(guest.zoomBefore);
    guest.zoomBefore = null;
    guest.wind.stop();
  }
  /** What player one's camera looks at while she slides, in the world; else null. Another child's own camera is given hers by {@link whizzOf}. */
  get slideFocus(): Vector3 | null {
    const first = this.who();
    return (first && this.guests.peek(first)?.focus) ?? null;
  }

  /** The drips, the snow machine and the zoo keeper, a frame on. */
  private liven({ content, penguins, drips, zooKeeper, stall }: Room, context: FrameContext, her: Spot, player: Player): void {
    const { dt, elapsed } = context;
    const { snow } = content;
    drips.update(dt, her);
    penguins.all.forEach(({ x, y, z, look }, i) => snow.warm(i, x, y + look.tall / 2, z, look.tall * 0.42));
    // flat-ok: over the hall's own flat floor
    snow.warm(penguins.all.length, her.x, player.position.y - PENGUIN_FLOOR_Y + 1.1, her.z, 0.6);
    const blew = snow.blowing;
    snow.update(dt, her);
    if (snow.blowing && !blew) penguins.lookUp();
    zooKeeper.update(dt, elapsed);
    stall.update(dt, elapsed);
    if (this.bubbleFor > 0) {
      this.bubbleFor -= dt;
      if (this.bubbleFor <= 0) this.hush();
      else this.bubble.updateScreenSize(this.deps.camera);
    }
  }

  dispose(): void {
    if (this.players) for (const actor of this.players.all) this.guests.peek(actor)?.wind.stop();
    this.room.spray.dispose();
    this.room.prints.dispose();
    this.room.drips.dispose();
    this.room.content.snow.dispose();
    this.room.content.lamps.dispose();
    this.room.feeding.dispose();
    this.room.penguins.dispose();
  }
}
