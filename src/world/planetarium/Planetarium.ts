import { Group, Vector3, type PerspectiveCamera } from 'three';
import type { FrameContext, GameSystem } from '../../core/types';
import type { IsoCamera } from '../../core/IsoCamera';
import { angleDelta, lerp, smoothstep } from '../../core/mathUtils';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { createPlanetariumExterior } from '../../art/models/planetariumAssets';
import { NameLabel } from '../../ui/NameLabel';
import { ANCHORS_BY_ID } from '../anchors';
import { standInPlot, type AnchorPlots } from '../AnchorPlots';
import type { InteriorControls } from '../building/Building';
import { groundUnder } from '../building/ground';
import { BuildingFrame } from '../buildingFrame';
import type { OpenAreaPoint } from '../dismount';
import { segmentAlongGround } from '../geo/segmentAlongGround';
import { highlightObject } from '../highlight';
import { pressAction, type InteractZone } from '../interact';
import { PLANETARIUM_ROOM } from '../interiors';
import type { PlacedEntry } from '../parkLayout';
import { SPACE_PLANETARIUM, spaceAt } from '../spaces';
import { Occupancy, type Visitor, type VisitorHost } from '../occupancy';
import type { SpaceChangeKind, SpaceTransitionControls } from '../SpaceManager';
import { STAR_DATA } from '../stars/catalogue';
import { bandWalkedThrough, type PortalBand } from '../tapSpacing';
import { terrainHeight } from '../terrain';
import type { LiftWalker } from '../lift/RideLifts';
import type { WayOut } from '../wayOut';
import { PLANETARIUM_DRUM_Z, PLANETARIUM_ROOM_RADIUS, PLANETARIUM_TOP_Y } from './dimensions';
import {
  PLANETARIUM_ARRIVAL,
  PLANETARIUM_FLOOR_Y,
  PLANETARIUM_ORIGIN_X,
  PLANETARIUM_ORIGIN_Z,
  freePlaceNear,
  planetariumStandSpots,
  type PlanetariumSeat,
} from './layout';
import type { Audience } from './Audience';
import type { PlanetariumRoomContent } from './room';
import type * as RoomModule from './room';
import type { StarShow } from './show';
import type { ShowHud } from './showHud';
import type { WhereFrom } from './whereFrom';
import { PLANETARIUM_ENTRANCE_ZONE, planetariumEntryBand, planetariumExitBand, planetariumSink } from './shell';

type PlanetariumRoomModule = typeof RoomModule;

export interface PlanetariumDeps {
  readonly plot: PlacedEntry;
  readonly anchorPlots: AnchorPlots;
  readonly camera: IsoCamera;
}

/** Where a link or a save puts her in the room, room-local. */
export interface PlanetariumPlace {
  readonly x: number;
  readonly z: number;
  /** `Player.facing`, degrees. */
  readonly facing?: number;
}

/** How near she comes before the room is fetched, and how far she steps off a door that would not open. The arcade's figures. */
const PREFETCH_RADIUS = 18;
const DOOR_STEP_AWAY = 1.5;
const DOORMAT_LOOK = 1.5;
/** How near the projector's middle a tap means it. */
const PROJECTOR_PICK_RADIUS = 1.1;
/** How near her place her walk must have ended for her to have got there: a walk's own arrival, and a bit. */
const THERE = 0.8;
/** Stopped this long, seconds, on her way: held up by somebody, not gone off elsewhere. */
const HELD_UP = 0.3;
/** Held up this near her place, metres, she takes it: somebody is stood just there. */
const NEARLY_THERE = 2;
/** Seconds to turn round in a space, wheels and all. */
const TURN_SECONDS = 0.7;
/** Seconds for the house lights to go down, or come up. */
const LIGHTS_SECONDS = 1.4;

/**
 * **The planetarium** (Jim, 26 December 2026): a domed building whose door leads
 * to a round dark room, its own space, where one press on the star
 * projector takes her to a place in the rows, and a show begins of the real
 * constellations (`show.ts`). The arcade's shape throughout
 * (`arcade/Arcade.ts`): the outside in its plot, the inside a lazy chunk built
 * behind the door's iris.
 */
export class Planetarium implements GameSystem, VisitorHost {
  readonly name = 'planetarium';
  /** Its doors open for every child, each on her own ({@link Occupancy}). */
  readonly servesVisitors = true;
  readonly roomRoot = new Group();
  readonly parkRoot = new Group();
  readonly frame: BuildingFrame;
  /** The show has begun, seen through this camera; or `null`, it is over. `Game` takes the view there and back. */
  onWatch: (camera: PerspectiveCamera | null) => void = () => undefined;

  private readonly physics: Physics;
  private readonly controls: InteriorControls;
  private readonly deps: PlanetariumDeps;
  /** Every child in the park, player one first: who is in the room, and each one's own door. */
  private readonly occupancy = new Occupancy();
  private readonly nameLabel: NameLabel;
  private readonly from = new Vector3();
  private readonly seatHolder: RideHolder = { holding: 'the star show', letGo: () => this.leaveShow(), companion: 'not a ride' };
  private uiRoot: HTMLElement | null = null;
  private room: { readonly content: PlanetariumRoomContent; readonly show: StarShow; readonly audience: Audience; readonly hud: { readonly words: ShowHud; readonly from: WhereFrom } | null } | null = null;
  private restoreInto: PlanetariumPlace | null = null;
  /** The place she is in, watching: a chair, or the space her wheelchair is in. */
  private seat: PlanetariumSeat | null = null;
  /** The place she is on her way to, having asked for the show. */
  private going: PlanetariumSeat | null = null;
  /** Where she last got on, for how long she has not, and how often she has set off again. */
  private held = { x: 0, z: 0, for: 0, tries: 0 };
  /** Turning round in her space, before the show: 0 to 1, from where she stopped. */
  private turn: { readonly x: number; readonly z: number; readonly yaw: number; done: number } | null = null;
  /** Who walks her to her place: `Game`'s tap navigator. Without one (a check) she is there at once. */
  walker: LiftWalker | null = null;
  /** The view has reached the dome, so the show runs. */
  private arrived = false;
  /** She is choosing whose sky to see, so the show waits. */
  private asking = false;
  private lights = 1;

  constructor(physics: Physics, controls: InteriorControls, deps: PlanetariumDeps) {
    this.physics = physics;
    this.controls = controls;
    this.deps = deps;
    this.roomRoot.name = 'the-planetarium-inside';
    this.roomRoot.position.set(PLANETARIUM_ORIGIN_X, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z);
    this.roomRoot.visible = false;
    this.furnishIfLoaded();

    const plot = deps.plot;
    const yaw = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);
    const ground = terrainHeight(plot.x, plot.z);
    const sink = planetariumSink(new BuildingFrame(plot.x, plot.z, yaw, ground));
    this.frame = new BuildingFrame(plot.x, plot.z, yaw, ground + sink);
    const exterior = createPlanetariumExterior();
    const group = deps.anchorPlots.getGroup('planetarium');
    this.parkRoot.name = 'the-planetarium-outside';
    this.parkRoot.add(exterior.root);
    segmentAlongGround(this.parkRoot);
    standInPlot(group, this.parkRoot, plot.x, plot.z, sink, yaw);
    group.add(this.parkRoot);
    deps.anchorPlots.setPlaceholderVisible('planetarium', false);
    // Solid as drawn; what glows is a hand's breadth of light on it.
    physics.solid(exterior.body, 'mesh', 'planetarium');

    this.nameLabel = new NameLabel({ id: 'planetarium-name', item: PLANETARIUM_ENTRANCE_ZONE, kind: 'name' }, ANCHORS_BY_ID.planetarium.signTitle, ANCHORS_BY_ID.planetarium.accent);
    this.nameLabel.sprite.position.set(0, PLANETARIUM_TOP_Y + 0.8, PLANETARIUM_DRUM_Z);
    this.parkRoot.add(this.nameLabel.sprite);
  }

  // --------------------------------------------------------- the room, lazily

  get furnished(): boolean {
    return this.room !== null;
  }

  furnish(): Promise<void> {
    if (this.room) return Promise.resolve();
    return Promise.all([PLANETARIUM_ROOM.load(), STAR_DATA.load()]).then(() => this.furnishIfLoaded());
  }

  private furnishIfLoaded(): void {
    const module = PLANETARIUM_ROOM.loaded;
    if (this.room || !module || !STAR_DATA.loaded) return;
    const content = this.physics.ownedBy('planetarium', () => module.furnishPlanetariumRoom({ roomRoot: this.roomRoot, physics: this.physics }));
    const show = new module.StarShow();
    this.roomRoot.add(show.root);
    const audience = this.physics.ownedBy('planetarium', () => new module.Audience(this.physics));
    this.roomRoot.add(audience.root);
    this.room = { content, show, audience, hud: this.uiRoot ? this.makeHud(module, this.uiRoot) : null };
  }

  private makeHud(module: PlanetariumRoomModule, uiRoot: HTMLElement): { readonly words: ShowHud; readonly from: WhereFrom } {
    const words = new module.ShowHud(uiRoot, {
      next: () => {
        if (!this.room?.show.next()) this.leaveShow();
      },
      back: () => {
        if (!this.room?.show.back()) this.askWhereFrom();
      },
      leave: () => this.leaveShow(),
    });
    const from = new module.WhereFrom(uiRoot, {
      here: () => this.showWhereSheIs(module),
      place: (id) => {
        this.room?.show.seenFrom(module.SKY_PLACES[id]);
        this.begin();
      },
      leave: () => this.leaveShow(),
    });
    return { words, from };
  }

  mountUi(uiRoot: HTMLElement): void {
    this.uiRoot = uiRoot;
    const module = PLANETARIUM_ROOM.loaded;
    if (this.room && !this.room.hud && module) this.room = { ...this.room, hud: this.makeHud(module, uiRoot) };
  }

  /** The show, once the room is furnished, for the checks. */
  get show(): StarShow | null {
    return this.room?.show ?? null;
  }

  private changeToRoom(visitor: Visitor, midpoint: () => void, kind: SpaceChangeKind = 'iris'): void {
    visitor.spaces.changeToFurnished(
      () => this.room !== null,
      () => this.furnish(),
      midpoint,
      () => {
        visitor.doorRefused = true;
      },
      kind,
    );
  }

  // --------------------------------------------------------------- state

  /** Player one is in the room. */
  get playerIsInside(): boolean {
    return this.occupancy.first?.inside ?? false;
  }

  /** Whether `player` is in the room: either child. */
  isInside(player: Player): boolean {
    return this.occupancy.of(player)?.inside ?? false;
  }

  /** One of player one's changes of space is running (her iris). */
  get isChanging(): boolean {
    return this.occupancy.first?.spaces.isChanging ?? false;
  }

  /** Player one: the show, her place and the walk to it are hers. */
  private get player(): Player | null {
    return this.occupancy.first?.player ?? null;
  }

  /** She is in her place, watching. */
  get watching(): boolean {
    return this.seat !== null;
  }

  /** Where the paths come to the door. */
  get doormat(): { readonly x: number; readonly z: number } {
    return { x: this.deps.plot.entranceX, z: this.deps.plot.entranceZ };
  }

  attachPlayer(player: Player): void {
    this.occupancy.setFirst(player, this.controls);
  }

  /** A child who is not player one, with her own controls: the doors open for her too. The show is still player one's to start and to sit at. */
  attachVisitor(player: Player, controls: SpaceTransitionControls): void {
    this.occupancy.add(player, controls);
  }

  /** A save restored into the room: it is switched on round her, or she waits at the door for it (`Arcade`'s rule). */
  adoptRestoredPlayer(): void {
    const visitor = this.occupancy.first;
    if (!visitor) return;
    const { player } = visitor;
    if (spaceAt(player.position.x, player.position.z) !== SPACE_PLANETARIUM) return;
    if (!this.room) {
      console.error('Land of Good Places: restored into the planetarium before its room was loaded. She waits at the door.');
      this.restoreInto = { x: player.position.x - PLANETARIUM_ORIGIN_X, z: player.position.z - PLANETARIUM_ORIGIN_Z, facing: (player.facing * 180) / Math.PI };
      return;
    }
    this.adopt(visitor);
  }

  /** `visitor` is standing in the room, put there by something that is not its door: it is where she is. */
  private adopt(visitor: Visitor): void {
    visitor.inside = true;
    this.roomRoot.visible = true;
    visitor.spaces.holdOff();
  }

  // --------------------------------------------------------------- doors

  /** `/planetarium`, and `?at=x,z&facing=deg` in the room's own metres; with `seat`, in her place and asked whose sky to see, or shown `from`'s. */
  requestEnter(at?: PlanetariumPlace, seat = false, from?: string): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    this.changeToRoom(visitor, () => {
      this.enterRoom(visitor, at);
      if (!seat) return;
      this.watchFromPlace(this.placeForHer(), true);
      if (from) this.watchFrom(from);
    });
    return true;
  }

  /** `/planetarium-door`: on the doormat, facing the door. */
  requestEnterDoor(): boolean {
    const visitor = this.occupancy.first;
    if (!visitor || visitor.player.riding || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.putOutside(visitor, this.frame.yaw + Math.PI));
    return true;
  }

  wayOut(): WayOut {
    const mat = this.doormat;
    return { x: mat.x, y: groundUnder(this.physics, mat.x, mat.z, terrainHeight(mat.x, mat.z) + DOORMAT_LOOK), z: mat.z, facing: this.frame.yaw };
  }

  /** Out through the door now. Player one, unless `player` says which child. */
  leaveNow(then: () => void, player?: Player): boolean {
    const visitor = player ? this.occupancy.of(player) : this.occupancy.first;
    if (!visitor || visitor.player.riding || !visitor.inside || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.putOutside(visitor), undefined, then);
    return true;
  }

  doorBands(): PortalBand[] {
    return [planetariumEntryBand(this.frame), planetariumExitBand()];
  }

  interactZones(): InteractZone[] {
    const room = this.room;
    if (!this.playerIsInside || !room) return [this.entranceZone()];
    // One press for everybody, from anywhere in the room. It stands where she
    // is to watch from, so her pets keep that place clear.
    const place = this.going ?? this.placeForHer();
    return [{
      id: 'planetarium-projector',
      label: 'the star projector',
      x: PLANETARIUM_ORIGIN_X,
      y: PLANETARIUM_FLOOR_Y + 1,
      z: PLANETARIUM_ORIGIN_Z,
      pickRadius: PROJECTOR_PICK_RADIUS,
      standX: PLANETARIUM_ORIGIN_X + place.standX,
      standZ: PLANETARIUM_ORIGIN_Z + place.standZ,
      reachX: PLANETARIUM_ORIGIN_X,
      reachZ: PLANETARIUM_ORIGIN_Z,
      standRadius: PLANETARIUM_ROOM_RADIUS,
      verb: 'Watch',
      highlight: highlightObject(room.content.projector),
      actions: () => (this.player?.riding || this.going ? [] : pressAction('Watch the stars!', () => this.goAndWatch(), 'star')),
    }];
  }

  openArea(): OpenAreaPoint[] {
    return planetariumStandSpots().map((spot) => ({ x: PLANETARIUM_ORIGIN_X + spot.x, z: PLANETARIUM_ORIGIN_Z + spot.z }));
  }

  /** Taken somewhere else, not by this room's own door: `check:exits`' move between spaces (its `releaseEverywhere`); nothing in the game does it. */
  releasePlayer(): void {
    const first = this.occupancy.first;
    if (first) this.release(first);
  }

  /** {@link releasePlayer}, for any child: a second child put down at player one's side from in here. */
  releaseVisitor(player: Player): void {
    const visitor = this.occupancy.of(player);
    if (visitor) this.release(visitor);
  }

  private release(visitor: Visitor): void {
    if (!visitor.inside) return;
    this.goneOut(visitor);
  }

  /** `visitor` is out of the room. Player one's walk to her place is over when it is she who goes; the room stays drawn for a child still in it. */
  private goneOut(visitor: Visitor): void {
    visitor.inside = false;
    if (visitor.index === 0) this.going = null;
    this.roomRoot.visible = this.occupancy.any;
  }

  // ------------------------------------------------------ taking her place

  /** The nearest free chair, or for her in her wheelchair the free space. */
  private placeForHer(): PlanetariumSeat {
    const { player } = this;
    const at = player?.position ?? { x: PLANETARIUM_ORIGIN_X, z: PLANETARIUM_ORIGIN_Z };
    return freePlaceNear(player?.usesWheelchair ? 'space' : 'chair', at.x - PLANETARIUM_ORIGIN_X, at.z - PLANETARIUM_ORIGIN_Z, this.room?.audience.walking.filter(({ doing }) => doing !== 'sat'));
  }

  /** The projector pressed: off to her place, and the show begins when she is there. */
  private goAndWatch(): void {
    if (!this.playerIsInside || this.player?.riding || this.isChanging) return;
    const place = this.placeForHer();
    if (!this.walker) {
      this.watchFromPlace(place, true);
      return;
    }
    this.going = place;
    this.held = { x: Infinity, z: Infinity, for: 0, tries: 0 };
    this.walkToPlace(place);
  }

  private walkToPlace(place: PlanetariumSeat): void {
    this.walker?.walkTo(PLANETARIUM_ORIGIN_X + place.standX, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + place.standZ);
  }

  /** On her way: there, or gone off somewhere else of her own accord. */
  private updateGoing(player: Player, dt: number): void {
    const place = this.going;
    if (!place) return;
    const { held } = this;
    if (Math.hypot(player.position.x - held.x, player.position.z - held.z) > 0.1) Object.assign(held, { x: player.position.x, z: player.position.z, for: 0 });
    else held.for += dt;
    const off = Math.hypot(player.position.x - PLANETARIUM_ORIGIN_X - place.standX, player.position.z - PLANETARIUM_ORIGIN_Z - place.standZ);
    const near = off < THERE || (held.for > HELD_UP && off < NEARLY_THERE);
    if (this.walker?.walking() && !(near && off >= THERE)) return;
    this.going = null;
    if (player.riding || this.isChanging) return;
    if (near) this.watchFromPlace(place);
    else if (held.for > HELD_UP && held.tries < 4) {
      // Not of her own accord: somebody was in her way, and is stepping out of it.
      held.tries += 1;
      held.for = 0;
      this.going = place;
      this.walkToPlace(place);
    }
  }

  private watchFromPlace(place: PlanetariumSeat, atOnce = false): void {
    const { player, room } = this;
    if (!player || !room) return;
    const from = { x: player.position.x, z: player.position.z, yaw: player.facing };
    player.beginRide(this.seatHolder);
    player.ridesInChair = place.kind === 'space';
    player.ridePosture = 'listening';
    this.seat = place;
    this.arrived = false;
    if (place.kind === 'space' && !atOnce) {
      this.turn = { ...from, done: 0 };
      this.updateTurn(player, place, 0);
      return;
    }
    player.setRidePose(PLANETARIUM_ORIGIN_X + place.x, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + place.z, place.yaw);
    this.raiseCurtain(room);
  }

  /** Round to face the projector, square in her space, and then the show. */
  private updateTurn(player: Player, place: PlanetariumSeat, dt: number): void {
    const { turn, room } = this;
    if (!turn || !room) return;
    turn.done = Math.min(1, turn.done + dt / TURN_SECONDS);
    const eased = smoothstep(0, 1, turn.done);
    player.setRidePose(
      lerp(turn.x, PLANETARIUM_ORIGIN_X + place.x, eased),
      PLANETARIUM_FLOOR_Y,
      lerp(turn.z, PLANETARIUM_ORIGIN_Z + place.z, eased),
      turn.yaw + angleDelta(turn.yaw, place.yaw) * eased,
    );
    if (turn.done < 1) return;
    this.turn = null;
    this.raiseCurtain(room);
  }

  private raiseCurtain(room: NonNullable<Planetarium['room']>): void {
    this.askWhereFrom();
    this.onWatch(room.show.camera);
  }

  /** Whose sky it is to be: the dark dome behind the question, and nothing moving on. */
  private askWhereFrom(): void {
    const { room } = this;
    if (!room) return;
    room.show.start();
    // No screen to ask on (a check): the show, over Britain.
    this.asking = room.hud !== null;
    room.hud?.from.ask('where');
  }

  /** The place is settled: curtain up. */
  private begin(): void {
    this.asking = false;
    this.room?.hud?.from.ask(null);
    this.room?.show.start();
  }

  /** The browser is asked, on her press and at no other time; the show goes on whatever it says. */
  private showWhereSheIs(module: PlanetariumRoomModule): void {
    const { seat } = this;
    this.room?.hud?.from.ask('finding');
    void module.whereSheIs().then((place) => {
      // She may have left and gone meanwhile.
      if (!seat || this.seat !== seat || !this.asking) return;
      this.room?.show.seenFrom(place);
      this.begin();
    });
  }

  /** `/star-show?from=australia`: that sky at once, unasked. */
  private watchFrom(id: string): void {
    const module = PLANETARIUM_ROOM.loaded;
    if (!module || !this.room || !module.isSkyPlaceId(id)) return;
    this.room.show.seenFrom(module.SKY_PLACES[id]);
    this.begin();
  }

  /** The show is over, or she has had enough: out of her place, free to go, with the lights coming back. */
  leaveShow(): void {
    const { seat, player } = this;
    if (!seat) return;
    this.seat = null;
    this.turn = null;
    this.asking = false;
    this.room?.hud?.words.show(false);
    this.room?.hud?.from.ask(null);
    if (player?.riding) player.endRide({ x: PLANETARIUM_ORIGIN_X + seat.standX, y: PLANETARIUM_FLOOR_Y, z: PLANETARIUM_ORIGIN_Z + seat.standZ });
    this.onWatch(null);
  }

  /** `Game`, every frame she watches: is the view at the dome yet? */
  viewArrived(arrived: boolean): void {
    this.arrived = arrived;
  }

  private updateShow(room: NonNullable<Planetarium['room']>, dt: number): void {
    const { seat, player } = this;
    // Something else ended the ride.
    if (seat && !player?.riding) this.leaveShow();
    if (player && this.seat) this.updateTurn(player, this.seat, dt);
    const on = this.seat !== null && !this.turn;
    this.lights = Math.min(1, Math.max(0, this.lights + (on ? -dt : dt) / LIGHTS_SECONDS));
    room.content.setLights(this.lights);
    const { show, hud } = room;
    show.dim(1 - this.lights);
    if (!on) {
      room.content.raiseSkyline(1);
      if (this.lights === 1 && show.root.visible) show.stop();
      return;
    }
    const aspect = typeof window === 'undefined' ? 1 : window.innerWidth / Math.max(1, window.innerHeight);
    if (hud) show.aside = hud.words.aside;
    if (!show.update(dt, this.arrived && !this.asking, aspect)) {
      this.leaveShow();
      return;
    }
    room.content.raiseSkyline(show.level);
    hud?.words.say(show.card, show.at === show.parts - 1);
    hud?.words.show(this.arrived && !this.asking);
  }

  /** Behind her once she looks up at the dome, and then not drawn or moved. */
  private updateAudience(audience: Audience, player: Player, dt: number): void {
    const seen = !(this.watching && this.arrived);
    audience.root.visible = seen;
    if (!seen) return;
    // `player` is the child the audience minds its manners round: player one while she is in, else the child who is.
    const [x, z] = [player.position.x - PLANETARIUM_ORIGIN_X, player.position.z - PLANETARIUM_ORIGIN_Z];
    audience.update(dt, this.watching ? null : { x, z, heading: this.going ? Math.atan2(this.going.standX - x, this.going.standZ - z) : null });
  }

  // --------------------------------------------------------------- a frame

  update(context: FrameContext): void {
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) visitors[i]!.spaces.update(context.dt);
    this.updateNameLabel();
    const first = this.occupancy.first;
    if (!first) return;
    const restore = this.restoreInto;
    if (restore && !first.spaces.isChanging) {
      this.restoreInto = null;
      this.standOutside(this.frame.yaw);
      this.controls.snapCamera();
      this.changeToRoom(first, () => this.enterRoom(first, restore));
    }
    // Whoever is in the room, player one before any other.
    let someone: Visitor | null = null;
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      const { player } = visitor;
      if (!this.room && !visitor.inside && Math.hypot(player.position.x - this.frame.x, player.position.z - this.frame.z) < PREFETCH_RADIUS) {
        PLANETARIUM_ROOM.load().catch(() => {
          // The door asks again.
        });
      }
      if (visitor.inside && !someone) someone = visitor;
    }
    // The room is alive for anyone in it. The walk to a place is player one's own.
    if (someone && this.room) {
      if (first.inside) this.updateGoing(first.player, context.dt);
      this.updateShow(this.room, context.dt);
      this.updateAudience(this.room.audience, someone.player, context.dt);
    }
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      const { player, spaces } = visitor;
      // A second child standing in the room without having come through its door (put down beside player one): it is where she is.
      if (visitor.index > 0 && !visitor.inside && !spaces.isChanging && this.room && spaceAt(player.position.x, player.position.z) === SPACE_PLANETARIUM) this.adopt(visitor);
      if (!spaces.isChanging && !player.riding) this.checkDoorways(visitor);
      if (visitor.inside && !spaces.isChanging && player.position.y < PLANETARIUM_FLOOR_Y - 2) { // flat-ok: two metres under the planetarium's floor; the room is its own flat space, off the sphere
        this.enterRoom(visitor);
        visitor.controls.snapCamera();
      }
    }
  }

  dispose(): void {
    this.room?.hud?.words.dispose();
    this.room?.hud?.from.dispose();
    this.room?.show.dispose();
    this.room?.audience.dispose();
  }

  private updateNameLabel(): void {
    if (this.playerIsInside) {
      this.nameLabel.withhold();
      return;
    }
    const camera = this.deps.camera;
    const at = this.nameLabel.sprite.getWorldPosition(this.from);
    this.nameLabel.updateScreenSize(camera.worldUnitsPerPixel, at.distanceTo(camera.focusPoint));
  }

  private checkDoorways(visitor: Visitor): void {
    const { player, spaces } = visitor;
    if (visitor.inside) {
      if (bandWalkedThrough(planetariumExitBand(), player)) spaces.throughDoor(() => this.putOutside(visitor));
      return;
    }
    if (spaces.settling) return;
    const band = planetariumEntryBand(this.frame);
    if (visitor.doorRefused) {
      if (Math.hypot(player.position.x - band.centreX, player.position.z - band.centreZ) > band.halfAlong + DOOR_STEP_AWAY) visitor.doorRefused = false;
      return;
    }
    if (bandWalkedThrough(band, player)) this.changeToRoom(visitor, () => this.enterRoom(visitor), 'door');
  }

  private enterRoom(visitor: Visitor, at: PlanetariumPlace = PLANETARIUM_ARRIVAL): void {
    // The audience goes to its places for a child coming into an empty room, or put down in it again; not under a child already in it.
    const fresh = visitor.inside || !this.occupancy.any;
    visitor.inside = true;
    this.roomRoot.visible = true;
    if (fresh) this.room?.audience.settle();
    visitor.player.teleportTo(PLANETARIUM_ORIGIN_X + at.x, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + at.z, ((at.facing ?? PLANETARIUM_ARRIVAL.facing) * Math.PI) / 180);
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

  private putOutside(visitor: Visitor, facing = this.frame.yaw): void {
    this.goneOut(visitor);
    const out = this.wayOut();
    visitor.player.teleportTo(out.x, out.y, out.z, facing);
  }

  /** The building from outside: walking in through the door is what enters. */
  private entranceZone(): InteractZone {
    const band = planetariumEntryBand(this.frame);
    const { plot } = this.deps;
    return {
      id: PLANETARIUM_ENTRANCE_ZONE,
      label: ANCHORS_BY_ID.planetarium.signTitle,
      x: plot.x,
      y: terrainHeight(plot.x, plot.z),
      z: plot.z,
      pickRadius: Math.hypot(plot.entranceX - plot.x, plot.entranceZ - plot.z) + 0.5,
      standX: band.centreX,
      standZ: band.centreZ,
    };
  }
}
