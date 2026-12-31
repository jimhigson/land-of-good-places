import { Group, type PerspectiveCamera, Vector3 } from 'three';
import type { Parade } from '../../entities/parade/Parade';
import type { IsoCamera } from '../../core/IsoCamera';
import { CAMERA_FACING_YAW } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { InteriorControls } from '../building/Building';
import { playYum } from '../../ui/chime';
import type { ManagedLabel } from '../../ui/LabelManager';
import { SpeechBubble } from '../../ui/SpeechBubble';
import type { OpenAreaPoint } from '../dismount';
import { highlightInstance, highlightObject } from '../highlight';
import type { Feet } from '../Footprints';
import type { KeeperFace } from '../KeeperFaces';
import type { ParkWater, WaterBody } from '../parkWater/ParkWater';
import { pressAction, type InteractZone } from '../interact';
import { PENGUIN_ROOM } from '../interiors';
import { SpaceManager, type SpaceChangeKind } from '../SpaceManager';
import { SPACE_PENGUIN_HOUSE, spaceAt } from '../spaces';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import type { RideWind } from '../thrillRide/wind';
import type { WayOut } from '../wayOut';
import { BUCKET, CHAIR, CHAIRS, FEED_SPOT, ZOO_KEEPER, gripAt, inWater, PENGUIN_ARRIVAL, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, penguinStandSpots, POOL, SLIDE, toPicture, toRoom, type Spot } from './layout';
import type { Drips } from './drips';
import type { Feeding } from './feeding';
import type { FishForHer } from './fishForHer';
import type { IceSlide } from './iceSlide';
import type { PetIceSlides } from './petSlides';
import type { HallPrints } from './prints';
import type { Penguins } from './Penguins';
import type * as RoomModule from './room';
import type { PenguinRoomContent } from './room';
import type { PenguinStall } from './stall';
import { PAINT_SPOT, SUIT_SPOT } from './stallPlan';
import type { Spray } from './spray';
import type { ZooKeeper } from './ZooKeeper';
import { penguinExitBand } from './shell';

export interface PenguinHouseDeps {
  /** Where the way out leads while the park has no plot for the house: the park's own way in. */
  readonly gate: WayOut;
  /** For sizing what is said on the screen. */
  readonly camera: IsoCamera;
  /** Offers her penguin face paint. */
  readonly paint: () => void;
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
const NOBODY: readonly KeeperFace[] = [];

/** Where a link or a save puts her in the room, room-local. */
export interface PenguinPlace {
  readonly x: number;
  readonly z: number;
  /** Not on the floor: how high. */
  readonly y?: number;
  /** `Player.facing`, degrees. */
  readonly facing?: number;
}

/**
 * **The Penguin House** (Jim, 30 December 2026): an igloo whose door leads to a
 * snowy hall, its own space, with penguins, a slide of ice and a pool. The
 * planetarium's shape throughout (`planetarium/Planetarium.ts`): the inside is
 * a lazy chunk, built behind the door's iris.
 */
export class PenguinHouse implements GameSystem {
  readonly name = 'penguinHouse';
  readonly roomRoot = new Group();
  /** `Game` puts her view here at feeding time, and back on her with null. */
  onWatch: (camera: PerspectiveCamera | null) => void = () => undefined;

  /** `Game`: a selfie or a panel has the screen. */
  screenIsTaken: () => boolean = () => false;

  private readonly physics: Physics;
  private readonly deps: PenguinHouseDeps;
  private readonly controls: InteriorControls;
  private readonly spaces: SpaceManager;
  private player: Player | null = null;
  private room: { readonly content: PenguinRoomContent; readonly penguins: Penguins; readonly feeding: Feeding; readonly slide: IceSlide; readonly drips: Drips; readonly zooKeeper: ZooKeeper; readonly stall: PenguinStall; readonly fishForHer: FishForHer; readonly pool: WaterBody; readonly prints: HallPrints; readonly petSlides: PetIceSlides; readonly spray: Spray; readonly wind: RideWind; readonly webs: readonly { readonly at: Readonly<Vector3>; readonly feet: Feet }[] } | null = null;
  private inside = false;
  private uiRoot: HTMLElement | null = null;
  private feedIn = FIRST_FEED;
  /** A link's: feeding time at once. */
  private feedAtOnce = false;
  private readonly feeder: RideHolder = { holding: 'the fish bucket', letGo: () => this.stopFeeding(), companion: 'not a ride' };
  private feedZones: InteractZone[] | null = null;
  /** What the zoo keeper says, and for how much longer, seconds. */
  private readonly bubble = new SpeechBubble({ id: 'penguin-house-say', item: '', kind: 'actionFeedback' }, PALETTE.markerSky);
  private bubbleFor = 0;
  /** The ice chair she is sitting on, or null. */
  private seatedOn: number | null = null;
  private readonly chairHolder: RideHolder = { holding: 'an ice chair', letGo: () => this.standUp(), companion: 'not a ride' };
  private chairZones: InteractZone[] | null = null;
  private restoreInto: PenguinPlace | null = null;

  constructor(physics: Physics, controls: InteriorControls, deps: PenguinHouseDeps) {
    this.physics = physics;
    this.controls = controls;
    this.deps = deps;
    this.spaces = new SpaceManager(controls);
    this.roomRoot.name = 'the-penguin-house-inside';
    this.roomRoot.position.set(PENGUIN_ORIGIN_X, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z);
    this.roomRoot.visible = false;
    this.furnishIfLoaded();
  }

  // --------------------------------------------------------- the room, lazily

  get furnished(): boolean {
    return this.room !== null;
  }

  furnish(): Promise<void> {
    if (this.room) return Promise.resolve();
    return PENGUIN_ROOM.load().then(() => this.furnishIfLoaded());
  }

  private furnishIfLoaded(): void {
    const module: typeof RoomModule | null = PENGUIN_ROOM.loaded;
    if (this.room || !module) return;
    this.room = this.physics.ownedBy('penguinHouse', () => {
      const content = module.furnishPenguinRoom({ roomRoot: this.roomRoot, physics: this.physics });
      const penguins = new module.Penguins(this.physics);
      this.roomRoot.add(penguins.root);
      const spray = new module.Spray();
      content.picture.add(spray.mesh);
      penguins.onSplash = (x, z, hard) => {
        module.playPenguinSplash(hard);
        spray.splash(x, -POOL.water, z, hard);
      };
      const feeding = new module.Feeding({ picture: content.picture, penguins, leave: () => this.stopFeeding() });
      feeding.setBucketFull(false);
      this.roomRoot.updateMatrixWorld(true);
      this.physics.solid(feeding.pail, 'hull', 'penguin house fish bucket');
      const slide = new module.IceSlide(this.physics, (x, z) => penguins.onSplash(x, z, 1));
      const { water } = content.parts;
      const pool = new module.HallWater(water, content.picture, penguins);
      this.parkWater?.add(pool);
      const drips = new module.Drips(content.tops, pool, module.WATER_MIDDLE);
      const zooKeeper = new module.ZooKeeper();
      const stall = new module.PenguinStall(this.deps.paint);
      content.picture.add(drips.root, zooKeeper.root, stall.root, this.bubble.sprite);
      this.bubble.anchorAt(ZOO_KEEPER.x, zooKeeper.height + 0.25, ZOO_KEEPER.z);
      zooKeeper.root.updateMatrixWorld(true);
      this.physics.solid(zooKeeper.solid, 'hull', 'penguin house zoo keeper');
      stall.makeSolid(this.physics);
      const fishForHer = new module.FishForHer({
        picture: content.picture,
        keeper: zooKeeper,
        call: () => this.say(LINES.fish),
        clear: (at) => this.isClear(at),
        landed: ({ x, z }) => {
          if (inWater(x, z)) module.playPenguinSplash(0.2);
        },
        caught: () => this.gobble(module),
      });
      const prints = new module.HallPrints(this.roomRoot);
      const petSlides = new module.PetIceSlides(penguins, (x, z) => penguins.onSplash(x, z, 0.8));
      petSlides.line = this.pets;
      const webs = penguins.all.map(({ look }, i) => ({ at: penguins.feet[i]!, feet: module.websOf(look.tall) }));
      return { content, penguins, feeding, slide, drips, zooKeeper, stall, fishForHer, pool, prints, petSlides, webs, spray, wind: new module.RideWind() };
    });
    if (this.uiRoot) this.room.feeding.mountUi(this.uiRoot);
  }

  /** The park's water, which has the one mirror there is: made after this house. */
  joinWater(water: ParkWater): void {
    this.parkWater = water;
    if (this.room) water.add(this.room.pool);
  }
  private parkWater: ParkWater | null = null;

  private changeToRoom(midpoint: () => void, kind: SpaceChangeKind = 'iris'): void {
    this.spaces.changeToFurnished(
      () => this.room !== null,
      () => this.furnish(),
      midpoint,
      () => undefined,
      kind,
    );
  }

  // --------------------------------------------------------------- state

  get playerIsInside(): boolean {
    return this.inside;
  }

  get isChanging(): boolean {
    return this.spaces.isChanging;
  }

  /** The penguins, once the room is furnished, for the checks. */
  get penguins(): Penguins | null {
    return this.room?.penguins ?? null;
  }

  /** She is at the bucket, throwing fish. */
  get feeding(): boolean {
    return this.room?.feeding.playing ?? false;
  }

  /** What she sees feeding time through. */
  get feedingCamera(): PerspectiveCamera | null {
    return this.room?.feeding.camera ?? null;
  }

  /** `Game`, every frame she feeds them: is the view there yet? */
  viewArrived(there: boolean): void {
    this.room?.feeding.arrived(there);
  }

  mountUi(uiRoot: HTMLElement): void {
    this.uiRoot = uiRoot;
    this.room?.feeding.mountUi(uiRoot);
  }

  /** Her pets: some go down the slide by themselves. */
  attachParade(parade: Parade): void {
    this.pets = parade;
    if (this.room) this.room.petSlides.line = parade;
  }
  private pets: Parade | null = null;

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** A save restored into the room: it is switched on round her, or she waits outside for it (`Arcade`'s rule). */
  adoptRestoredPlayer(): void {
    const player = this.player;
    if (!player || spaceAt(player.position.x, player.position.z) !== SPACE_PENGUIN_HOUSE) return;
    if (!this.room) {
      console.error('Land of Good Places: restored into the Penguin House before its room was loaded. She waits outside.');
      this.restoreInto = { x: player.position.x - PENGUIN_ORIGIN_X, z: player.position.z - PENGUIN_ORIGIN_Z, facing: (player.facing * 180) / Math.PI };
      return;
    }
    this.inside = true;
    this.roomRoot.visible = true;
    this.room.penguins.settle();
    this.spaces.holdOff();
  }

  // --------------------------------------------------------------- doors

  /** `/penguin-house`, and `?at=x,z&facing=deg` in the room's own metres. */
  requestEnter(at?: PenguinPlace, feeding = false): boolean {
    const player = this.player;
    if (!player || player.riding || this.spaces.isChanging) return false;
    this.feedAtOnce = feeding;
    this.changeToRoom(() => this.enterRoom(at));
    return true;
  }

  wayOut(): WayOut {
    return this.deps.gate;
  }

  leaveNow(then: () => void): boolean {
    const player = this.player;
    if (!player || player.riding || !this.inside || this.spaces.isChanging) return false;
    this.spaces.changeTo(() => this.standOutside(), undefined, then);
    return true;
  }

  doorBands(): PortalBand[] {
    return [penguinExitBand()];
  }

  interactZones(): InteractZone[] {
    if (!this.inside || !this.room || this.feeding) return [];
    this.chairZones ??= CHAIRS.map((_, which) => this.chairZone(this.room!, which));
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
  private chairZone(room: NonNullable<PenguinHouse['room']>, which: number): InteractZone {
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
    if (!player || !chair || !this.inside || player.riding || this.spaces.isChanging) return;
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
    if (this.room) this.room.zooKeeper.saying = line;
  }

  /** She could stand at a place in the picture's frame. */
  private isClear(at: Spot): boolean {
    const { x, z } = toRoom(at.x, at.z);
    return this.player !== null && this.player.fitsAt(clearAt.set(PENGUIN_ORIGIN_X + x, PENGUIN_FLOOR_Y + OFF_THE_FLOOR, PENGUIN_ORIGIN_Z + z));
  }

  /** The zoo keeper's fish: down in one, and a happy hop. */
  private gobble(module: typeof RoomModule): void {
    const { player } = this;
    if (!player) return;
    const { food, paint } = module.fishSnack();
    player.eating.have('fish', food, paint, () => {
      playYum();
      if (!player.riding && !player.isAirborne) player.launch(HAPPY_HOP);
    });
  }

  /** Dressed as a penguin, she is thrown a fish now and then; not while anything else has her. */
  private fishTime({ fishForHer, slide }: NonNullable<PenguinHouse['room']>, dt: number, her: Spot): void {
    const player = this.player!;
    if (this.feeding) {
      if (fishForHer.busy) fishForHer.clear();
      return;
    }
    const free = !player.riding && !slide.going && !player.eating.active && !this.spaces.isChanging && !this.screenIsTaken();
    fishForHer.update(dt, free ? { ...her, up: player.position.y - PENGUIN_FLOOR_Y } : null); // flat-ok: over the hall's own flat floor
  }

  private hush(): void {
    this.bubble.setText(null);
    this.bubbleFor = 0;
    if (this.room) this.room.zooKeeper.saying = null;
  }

  /** For the park's `LabelManager`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [this.bubble];
  }

  /** Where the keepers look. */
  get keeperFaces(): readonly KeeperFace[] {
    return this.room ? (this.faces ??= [this.room.zooKeeper.face, this.room.stall.face]) : NOBODY;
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
    if (!player || !room || player.riding || !this.inside || this.feeding) return false;
    player.beginRide(this.feeder);
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    player.setRidePose(PENGUIN_ORIGIN_X + FEED_SPOT.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + FEED_SPOT.z, (FEED_SPOT.facing * Math.PI) / 180);
    room.feeding.start();
    this.hush();
    room.zooKeeper.hasBucket(false);
    room.content.snow.thin = true;
    this.onWatch(room.feeding.camera);
    return true;
  }

  /** All fed, or she has had enough: back on her own feet by the bucket. */
  private stopFeeding(): void {
    const { player, room } = this;
    if (!room || !this.feeding) return;
    // Fed: the next time is a while off. Left early: it waits for her.
    const { won } = room.feeding.game;
    if (won) this.feedIn = NEXT_FEED;
    room.zooKeeper.hasBucket(true);
    room.content.snow.thin = false;
    room.feeding.stop();
    room.feeding.setBucketFull(this.feedIn <= 0);
    if (player?.rideHolder === this.feeder) player.endRide({ x: PENGUIN_ORIGIN_X + FEED_SPOT.x, y: PENGUIN_FLOOR_Y, z: PENGUIN_ORIGIN_Z + FEED_SPOT.z, facing: (FEED_SPOT.facing * Math.PI) / 180 });
    this.onWatch(null);
    if (won && this.inside) this.say(LINES.done);
  }

  private feedingTime(room: NonNullable<PenguinHouse['room']>, dt: number): void {
    if (this.feeding) {
      if (!room.feeding.update(dt)) this.stopFeeding();
      return;
    }
    if (this.feedAtOnce && !this.spaces.isChanging) {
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
    PENGUIN_ROOM.loaded?.playFeedingBell();
    room.penguins.gather(true);
    this.say(LINES.time);
  }

  openArea(): OpenAreaPoint[] {
    return [...penguinStandSpots(), PAINT_SPOT, SUIT_SPOT].map((spot) => ({ x: PENGUIN_ORIGIN_X + spot.x, z: PENGUIN_ORIGIN_Z + spot.z }));
  }

  /** Taken somewhere else behind another's iris ("Next day"). */
  releasePlayer(): void {
    if (!this.inside) return;
    this.stopFeeding();
    this.standUp();
    this.hush();
    this.outside();
  }

  // --------------------------------------------------------------- a frame

  update(context: FrameContext): void {
    this.spaces.update(context.dt);
    const player = this.player;
    if (!player) return;
    const restore = this.restoreInto;
    if (restore && !this.spaces.isChanging) {
      this.restoreInto = null;
      this.standOutside();
      this.controls.snapCamera();
      this.changeToRoom(() => this.enterRoom(restore));
    }
    if (!this.inside || !this.room) return;
    this.room.slide.update(context.dt, player);
    const her = toPicture(player.position.x - PENGUIN_ORIGIN_X, player.position.z - PENGUIN_ORIGIN_Z);
    // flat-ok: over the hall's own flat floor. In the air she keeps the grip she left it with.
    if (!player.isAirborne) player.grip = gripAt(her, player.position.y - PENGUIN_FLOOR_Y);
    this.feedingTime(this.room, context.dt);
    this.fishTime(this.room, context.dt, her);
    const { petSlides, slide } = this.room;
    petSlides.update(context.dt, her, !player.riding && !this.spaces.isChanging, slide.going);
    this.room.penguins.update(context.dt, { ...her, slide: slide.going ?? petSlides.sliding });
    this.whizz(this.room, context.dt, her);
    this.liven(this.room, context, her);
    if (!player.riding) this.room.prints.update({ at: player.position, wheels: player.usesWheelchair }, this.pets?.standing() ?? [], this.room.webs);
    if (this.seatedOn !== null) {
      if (!player.riding) this.seatedOn = null;
      else if (context.input.justPressed('jump')) this.standUp();
    }
    if (this.spaces.isChanging || player.riding) return;
    if (bandWalkedThrough(penguinExitBand(), player)) this.spaces.throughDoor(() => this.standOutside());
    if (player.position.y < PENGUIN_FLOOR_Y - 3) { // flat-ok: three metres under its floor; the room is its own flat space, off the sphere
      this.enterRoom();
      this.controls.snapCamera();
    }
  }

  /**
   * While she whizzes down the ice: chips of it fly, the wind rises, and the
   * camera stands a little further off and looks at the hill more than at her,
   * or it would go round and round with her.
   */
  private whizz({ slide, spray, wind, penguins }: NonNullable<PenguinHouse['room']>, dt: number, her: Spot): void {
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
    this.room?.wind.stop();
  }
  /** What the camera looks at while she slides, in the world; else null. */
  slideFocus: Vector3 | null = null;
  private follows: number = WHIZZ.hers;
  private zoomBefore: number | null = null;

  /** The drips, the snow machine and the zoo keeper, a frame on. */
  private liven({ content, penguins, drips, zooKeeper, stall }: NonNullable<PenguinHouse['room']>, context: FrameContext, her: Spot): void {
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
    this.room?.wind.stop();
    this.room?.spray.dispose();
    this.room?.prints.dispose();
    this.room?.drips.dispose();
    this.room?.content.snow.dispose();
    this.room?.feeding.dispose();
    this.room?.penguins.dispose();
  }

  private enterRoom(at: PenguinPlace = PENGUIN_ARRIVAL): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.roomRoot.visible = true;
    this.room?.penguins.settle();
    player.teleportTo(PENGUIN_ORIGIN_X + at.x, PENGUIN_FLOOR_Y + (at.y ?? 0), PENGUIN_ORIGIN_Z + at.z, ((at.facing ?? PENGUIN_ARRIVAL.facing) * Math.PI) / 180);
  }

  private outside(): void {
    this.room?.fishForHer.clear();
    this.calmDown();
    this.room?.petSlides.callHome();
    this.inside = false;
    this.roomRoot.visible = false;
    if (this.player) this.player.grip = 1;
  }

  private standOutside(): void {
    const player = this.player;
    if (!player) return;
    this.hush();
    this.outside();
    const out = this.wayOut();
    player.teleportTo(out.x, out.y, out.z, out.facing);
  }
}
