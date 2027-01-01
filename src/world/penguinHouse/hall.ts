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
import { pressAction, type InteractZone } from '../interact';
import { RideWind } from '../thrillRide/wind';
import { BUCKET, CHAIR, CHAIRS, FEED_SPOT, ZOO_KEEPER, gripAt, inWater, KEEPER_SPOT, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, penguinStandSpots, POOL, SLIDE, SLIDE_LOOK_SPOT, SLIDE_TOP_SPOT, toPicture, toRoom, type Spot } from './layout';
import type { PenguinPlace } from './PenguinHouse';
import { Drips } from './drips';
import { Feeding } from './feeding';
import { FishForHer, fishSnack } from './fishForHer';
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
  /** An iris is closing or opening. */
  readonly changing: () => boolean;
  /** Her view to here at feeding time, and back on her with null. */
  readonly onWatch: (camera: PerspectiveCamera | null) => void;
  /** Offers her penguin face paint. */
  readonly paint: () => void;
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
  readonly slide: IceSlide;
  readonly drips: Drips;
  readonly zooKeeper: ZooKeeper;
  readonly stall: PenguinStall;
  readonly fishForHer: FishForHer;
  readonly pool: HallWater;
  readonly prints: HallPrints;
  readonly petSlides: PetIceSlides;
  readonly spray: Spray;
  readonly wind: RideWind;
  readonly webs: readonly { readonly at: Readonly<Vector3>; readonly feet: Feet }[];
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
  private player: Player | null = null;
  private pets: Parade | null = null;
  private feedIn = FIRST_FEED;
  /** A link's: feeding time at once. */
  feedAtOnce = false;
  private readonly feeder: RideHolder = { holding: 'the fish bucket', letGo: () => this.stopFeeding(), companion: 'not a ride' };
  private feedZones: InteractZone[] | null = null;
  /** For how much longer the zoo keeper says it, seconds. */
  private bubbleFor = 0;
  /** The ice chair she is sitting on, or null. */
  private seatedOn: number | null = null;
  private readonly chairHolder: RideHolder = { holding: 'an ice chair', letGo: () => this.standUp(), companion: 'not a ride' };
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
    const slide = new IceSlide(this.physics, (x, z) => penguins.onSplash(x, z, 1));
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
    });
    const prints = new HallPrints(this.roomRoot);
    const petSlides = new PetIceSlides(penguins, (x, z) => penguins.onSplash(x, z, 0.8));
    const webs = penguins.all.map(({ look }, i) => ({ at: penguins.feet[i]!, feet: websOf(look.tall) }));
    return { content, penguins, feeding, slide, drips, zooKeeper, stall, fishForHer, pool, prints, petSlides, webs, spray, wind: new RideWind() };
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

  viewArrived(there: boolean): void {
    this.room.feeding.arrived(there);
  }

  mountUi(uiRoot: HTMLElement): void {
    this.room.feeding.mountUi(uiRoot);
  }

  attachPlayer(player: Player | null): void {
    this.player = player;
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

  interactZones(): InteractZone[] {
    if (this.feeding) return [];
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
      actions: () => {
        if (keeper.handing || this.player?.riding) return [];
        return pressAction('Feed them!', () => {
          this.say(LINES.here);
          keeper.handOver(() => this.startFeeding());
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
      actions: () => {
        if (this.seatedOn === which) return [{ id: 'get-up', label: 'Get up', run: () => this.standUp() }];
        if (this.player?.riding) return [];
        return pressAction('Sit down', () => this.sit(which), 'seat');
      },
    };
  }

  private sit(which: number): void {
    const { player } = this;
    const chair = CHAIRS[which];
    if (!player || !chair || player.riding || this.deps.changing()) return;
    const at = toRoom(chair.x + Math.sin(chair.turn) * SITS_FORWARD, chair.z + Math.cos(chair.turn) * SITS_FORWARD);
    player.beginRide(this.chairHolder);
    player.setRidePose(PENGUIN_ORIGIN_X + at.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + at.z, chair.turn + CAMERA_FACING_YAW);
    player.ridePosture = 'listening';
    this.seatedOn = which;
  }

  private standUp(): void {
    const { player } = this;
    const chair = this.seatedOn === null ? undefined : CHAIRS[this.seatedOn];
    this.seatedOn = null;
    if (!chair || player?.rideHolder !== this.chairHolder) return;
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
    return this.player !== null && this.player.fitsAt(clearAt.set(PENGUIN_ORIGIN_X + x, PENGUIN_FLOOR_Y + OFF_THE_FLOOR, PENGUIN_ORIGIN_Z + z));
  }

  /** The zoo keeper's fish: down in one, and a happy hop. */
  private gobble(): void {
    const { player } = this;
    if (!player) return;
    const { food, paint } = fishSnack();
    player.eating.have('fish', food, paint, () => {
      playYum();
      if (!player.riding && !player.isAirborne) player.launch(HAPPY_HOP);
    });
  }

  /** Dressed as a penguin, she is thrown a fish now and then; not while anything else has her. */
  private fishTime({ fishForHer, slide }: Room, dt: number, her: Spot): void {
    const player = this.player!;
    if (this.feeding) {
      if (fishForHer.busy) fishForHer.clear();
      return;
    }
    const free = !player.riding && !slide.going && !player.eating.active && !this.deps.changing() && !this.deps.screenIsTaken();
    fishForHer.update(dt, free ? { ...her, up: player.position.y - PENGUIN_FLOOR_Y } : null); // flat-ok: over the hall's own flat floor
  }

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
      actions: () => pressAction('Feed them!', () => this.startFeeding(), 'fish'),
    };
  }

  // -------------------------------------------------------- feeding time

  startFeeding(): boolean {
    const { player, room } = this;
    if (!player || player.riding || this.feeding) return false;
    player.beginRide(this.feeder);
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    player.setRidePose(PENGUIN_ORIGIN_X + FEED_SPOT.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + FEED_SPOT.z, (FEED_SPOT.facing * Math.PI) / 180);
    room.feeding.start();
    this.hush();
    room.zooKeeper.hasBucket(false);
    room.content.snow.thin = true;
    this.deps.onWatch(room.feeding.camera);
    return true;
  }

  /** All fed, or she has had enough: back on her own feet by the bucket. */
  private stopFeeding(): void {
    const { player, room } = this;
    if (!this.feeding) return;
    // Fed: the next time is a while off. Left early: it waits for her.
    const { won } = room.feeding.game;
    if (won) this.feedIn = NEXT_FEED;
    room.zooKeeper.hasBucket(true);
    room.content.snow.thin = false;
    room.feeding.stop();
    room.feeding.setBucketFull(this.feedIn <= 0);
    if (player?.rideHolder === this.feeder) player.endRide({ x: PENGUIN_ORIGIN_X + FEED_SPOT.x, y: PENGUIN_FLOOR_Y, z: PENGUIN_ORIGIN_Z + FEED_SPOT.z, facing: (FEED_SPOT.facing * Math.PI) / 180 });
    this.deps.onWatch(null);
    if (won) this.say(LINES.done);
  }

  private feedingTime(room: Room, dt: number): void {
    if (this.feeding) {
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

  /** She is taken out of it: whatever she was at is over. */
  empty(): void {
    this.room.fishForHer.clear();
    this.stopFeeding();
    this.standUp();
    this.hush();
    this.calmDown();
    this.room.petSlides.callHome();
    if (this.player) this.player.grip = 1;
  }

  /** While she is in it. */
  update(context: FrameContext): void {
    const player = this.player;
    if (!player) return;
    this.room.slide.update(context.dt, player);
    const her = toPicture(player.position.x - PENGUIN_ORIGIN_X, player.position.z - PENGUIN_ORIGIN_Z);
    // flat-ok: over the hall's own flat floor. In the air she keeps the grip she left it with.
    if (!player.isAirborne) player.grip = gripAt(her, player.position.y - PENGUIN_FLOOR_Y);
    this.feedingTime(this.room, context.dt);
    this.fishTime(this.room, context.dt, her);
    const { petSlides, slide } = this.room;
    petSlides.update(context.dt, her, !player.riding && !this.deps.changing(), slide.going);
    this.room.penguins.update(context.dt, { ...her, slide: slide.going ?? petSlides.sliding });
    this.whizz(this.room, context.dt, her);
    this.liven(this.room, context, her);
    if (!player.riding) this.room.prints.update({ at: player.position, wheels: player.usesWheelchair }, this.pets?.standing() ?? [], this.room.webs);
    if (this.seatedOn !== null) {
      if (!player.riding) this.seatedOn = null;
      else if (context.input.justPressed('jump')) this.standUp();
    }
  }

  /**
   * While she whizzes down the ice: chips of it fly, the wind rises, and the
   * camera stands a little further off and looks at the hill more than at her,
   * or it would go round and round with her.
   */
  private whizz({ slide, spray, wind, penguins }: Room, dt: number, her: Spot): void {
    const { going } = slide;
    const player = this.player!;
    const { camera } = this.deps;
    spray.update(dt);
    for (const one of penguins.all) if (one.doing === 'slide') spray.chips(dt * 0.4, one.x, one.y, one.z, one.facing, one.speed);
    if (going && this.zoomBefore === null) {
      this.zoomBefore = camera.targetZoom;
      camera.setZoomTarget(this.zoomBefore * WHIZZ.zoom);
      wind.start();
      this.follows = WHIZZ.hers;
    }
    if (!going) {
      this.calmDown();
      return;
    }
    wind.update(going.speed * WHIZZ.wind);
    spray.chips(dt, her.x, player.position.y - PENGUIN_FLOOR_Y, her.z, player.facing - Math.PI / 4, going.speed); // flat-ok: over the hall's own flat floor
    // From the hill in the bends to her at its foot.
    const k = going.along > OUT_OF_THE_BENDS ? 1 : WHIZZ.hers;
    this.follows += (k - this.follows) * Math.min(1, dt * 4);
    const middle = toRoom(SLIDE.x, SLIDE.z);
    const [x, z] = [PENGUIN_ORIGIN_X + middle.x, PENGUIN_ORIGIN_Z + middle.z];
    (this.slideFocus ??= player.position.clone()).set(x + (player.position.x - x) * this.follows, player.position.y + 0.6, z + (player.position.z - z) * this.follows); // flat-ok: as above
  }
  /** Down, or out of the house: the camera is as it was, and the wind drops. */
  private calmDown(): void {
    this.slideFocus = null;
    if (this.zoomBefore === null) return;
    this.deps.camera.setZoomTarget(this.zoomBefore);
    this.zoomBefore = null;
    this.room.wind.stop();
  }
  /** What the camera looks at while she slides, in the world; else null. */
  slideFocus: Vector3 | null = null;
  private follows: number = WHIZZ.hers;
  private zoomBefore: number | null = null;

  /** The drips, the snow machine and the zoo keeper, a frame on. */
  private liven({ content, penguins, drips, zooKeeper, stall }: Room, context: FrameContext, her: Spot): void {
    const { dt, elapsed } = context;
    const { snow } = content;
    drips.update(dt, her);
    penguins.all.forEach(({ x, y, z, look }, i) => snow.warm(i, x, y + look.tall / 2, z, look.tall * 0.42));
    // flat-ok: over the hall's own flat floor
    snow.warm(penguins.all.length, her.x, (this.player?.position.y ?? 0) - PENGUIN_FLOOR_Y + 1.1, her.z, 0.6);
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
    this.room.wind.stop();
    this.room.spray.dispose();
    this.room.prints.dispose();
    this.room.drips.dispose();
    this.room.content.snow.dispose();
    this.room.content.lamps.dispose();
    this.room.feeding.dispose();
    this.room.penguins.dispose();
  }
}
