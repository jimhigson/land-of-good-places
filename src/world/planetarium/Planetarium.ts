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
import { OwnSweep, ParkPlayers, PerPlayer, type Actor } from '../players';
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
import type { WhereFrom, WhereFromActions } from './whereFrom';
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

/** One child and the show: her place in the rows, her walk to it, and her view of the dome. */
interface Watcher {
  readonly actor: Actor;
  /** The place she is in, watching: a chair, or the space her wheelchair is in. */
  seat: PlanetariumSeat | null;
  /** The place she is on her way to, having asked for the show. */
  going: PlanetariumSeat | null;
  /** Where she last got on, for how long she has not, and how often she has set off again. */
  held: { x: number; z: number; for: number; tries: number };
  /** Turning round in her space, before the show: 0 to 1, from where she stopped. */
  turn: { readonly x: number; readonly z: number; readonly yaw: number; done: number } | null;
  /** Her view has reached the dome. */
  arrived: boolean;
  /** Her own half's camera given back (two players); null while `Game` has her view, or she is not watching. */
  letGo: (() => void) | null;
  /** Her own view on its way up into the dome, or home from it (two players). */
  readonly sweep: OwnSweep;
  /** Whose sky to see, asked of a child who is not player one, in her own half and by her own buttons. Made the first time she is asked. */
  from: WhereFrom | null;
  readonly holder: RideHolder;
}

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
  /** Each child's own place in the rows, her walk to it and her view of the dome. */
  private readonly watchers = new PerPlayer<Watcher>((actor) => ({
    actor,
    seat: null,
    going: null,
    held: { x: 0, z: 0, for: 0, tries: 0 },
    turn: null,
    arrived: false,
    letGo: null,
    sweep: new OwnSweep(actor),
    from: null,
    holder: { holding: 'the star show', letGo: () => this.leaveShow(actor), companion: 'not a ride' },
  }));
  /** The park's list of players; a planetarium with no park round it (a check's) has its own, of player one. */
  private players = new ParkPlayers();
  private ownList = true;
  /**
   * The child whose show it is: the card's Next and Back are hers. Player one
   * whenever she is watching, else the first to have sat down.
   */
  private host: Actor | null = null;
  /** The host's buttons given back, when she is not player one. */
  private hostGives: (() => void) | null = null;
  private uiRoot: HTMLElement | null = null;
  private room: { readonly content: PlanetariumRoomContent; readonly show: StarShow; readonly audience: Audience; readonly hud: { readonly words: ShowHud; readonly from: WhereFrom } | null } | null = null;
  private restoreInto: PlanetariumPlace | null = null;
  /** Who walks player one to her place: `Game`'s tap navigator. Without one (a check) she is there at once. Another child is walked by her own (`Actor.walkTo`). */
  walker: LiftWalker | null = null;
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
    this.nameLabel.place = true;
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
    const from = new module.WhereFrom(uiRoot, this.skyAnswers(module));
    return { words, from };
  }

  /** What `by` (player one where nobody is named) can answer to whose sky it is to be. */
  private skyAnswers(module: PlanetariumRoomModule, by?: Actor): WhereFromActions {
    return {
      here: () => this.showWhereSheIs(module, by),
      place: (id) => {
        this.room?.show.seenFrom(module.SKY_PLACES[id]);
        this.begin();
      },
      leave: () => this.leaveShow(by),
    };
  }

  /** The question as it is asked of `host`: the page's for player one, a child's own for any other. Null with no screen to ask on (a check). */
  private questionFor(host: Actor | null): WhereFrom | null {
    const hud = this.room?.hud;
    if (!hud || !host) return null;
    if (host.index === 0) return hud.from;
    const module = PLANETARIUM_ROOM.loaded;
    if (!module || !host.screen || !this.uiRoot) return null;
    return (this.watchers.of(host).from ??= new module.WhereFrom(this.uiRoot, this.skyAnswers(module, host), host.screen.buttons));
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

  /** `by`, or player one where nobody is named (a check, calling it bare); null before anybody is in the park. */
  private who(by?: Actor | null): Actor | null {
    return by ?? (this.players.any ? this.players.first : null);
  }

  /** Player one is in her place, watching: what `Game` asks, for her keys and her pointer. */
  get watching(): boolean {
    const first = this.who();
    return first !== null && this.watchers.peek(first)?.seat != null;
  }

  /** Whether `player` is in her place, watching: either child. */
  isWatching(player: Player): boolean {
    const actor = this.players.of(player);
    return actor !== null && this.watchers.peek(actor)?.seat != null;
  }

  /** Where the paths come to the door. */
  get doormat(): { readonly x: number; readonly z: number } {
    return { x: this.deps.plot.entranceX, z: this.deps.plot.entranceZ };
  }

  attachPlayer(player: Player): void {
    this.occupancy.setFirst(player, this.controls);
    if (this.ownList) this.players.setFirst(player);
  }

  /** The park's list of players (`players/ParkPlayers.ts`): the show is for every child in the room, each in her own place. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
    this.ownList = false;
  }

  /** A child who is not player one, with her own controls: the doors open for her too, and the projector and a place in the rows are as much hers. */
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
      const first = this.who();
      if (!first) return;
      this.watchFromPlace(first, this.placeFor(first), true);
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

  /** What `by` can press: the projector, if she is in the room; the way in from outside. Player one where nobody is named. */
  interactZones(by?: Actor): InteractZone[] {
    const room = this.room;
    const asks = this.who(by);
    const inside = by ? this.isInside(by.player) : this.playerIsInside;
    if (!inside || !room || !asks) return [this.entranceZone()];
    // One press for everybody, from anywhere in the room. It stands where she
    // is to watch from, so her pets keep that place clear.
    const place = this.watchers.of(asks).going ?? this.placeFor(asks);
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
      // Whoever presses it goes to a place of her own; the show is everybody's who sits down.
      everyone: true,
      actions: (by) => {
        const her = this.who(by) ?? asks;
        return her.player.riding || this.watchers.of(her).going ? [] : pressAction('Watch the stars!', (by) => this.goAndWatch(this.who(by) ?? her), 'star');
      },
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
    const actor = this.players.of(visitor.player);
    const watcher = actor && this.watchers.peek(actor);
    if (actor && watcher) {
      watcher.going = null;
      // Taken out of her place by something that is not the show's end.
      if (watcher.seat) this.leaveShow(actor, false, true);
    }
    this.roomRoot.visible = this.occupancy.any;
  }

  // ------------------------------------------------------ taking her place

  /** The nearest free chair to `by`, or for her in her wheelchair the free space: not one another child has, or is on her way to. */
  private placeFor(by: Actor): PlanetariumSeat {
    const { player } = by;
    const taken: { x: number; z: number }[] = this.room?.audience.walking.filter(({ doing }) => doing !== 'sat') ?? [];
    for (const other of this.players.all) {
      const place = other === by ? null : (this.watchers.peek(other)?.seat ?? this.watchers.peek(other)?.going);
      if (place) taken.push({ x: place.standX, z: place.standZ });
    }
    return freePlaceNear(player.usesWheelchair ? 'space' : 'chair', player.position.x - PLANETARIUM_ORIGIN_X, player.position.z - PLANETARIUM_ORIGIN_Z, taken);
  }

  /** Player one's walk is `Game`'s navigator ({@link walker}); another child's is her own. Null: nobody to walk her (a check), so she is there at once. */
  private walks(by: Actor): ((x: number, y: number, z: number) => void) | null {
    if (by.index === 0) return this.walker ? (x, y, z) => this.walker!.walkTo(x, y, z) : null;
    return by.screen ? (x, y, z) => void by.walkTo(x, y, z) : null;
  }

  /** The projector pressed: off to her place, and the show begins (or is joined) when she is there. */
  private goAndWatch(by: Actor): void {
    const visitor = this.occupancy.of(by.player);
    if (!visitor?.inside || by.player.riding || visitor.spaces.isChanging) return;
    const place = this.placeFor(by);
    const watcher = this.watchers.of(by);
    if (!this.walks(by)) {
      this.watchFromPlace(by, place, true);
      return;
    }
    watcher.going = place;
    watcher.held = { x: Infinity, z: Infinity, for: 0, tries: 0 };
    this.walkToPlace(by, place);
  }

  private walkToPlace(by: Actor, place: PlanetariumSeat): void {
    this.walks(by)?.(PLANETARIUM_ORIGIN_X + place.standX, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + place.standZ);
  }

  /** On her way: there, or gone off somewhere else of her own accord. */
  private updateGoing(watcher: Watcher, changing: boolean, dt: number): void {
    const place = watcher.going;
    if (!place) return;
    const { held, actor } = watcher;
    const { player } = actor;
    // Another child walking off with her own stick or keys has changed her mind (player one's navigator says so itself).
    if (actor.index > 0 && actor.controls?.manualMoveActive) {
      watcher.going = null;
      return;
    }
    if (Math.hypot(player.position.x - held.x, player.position.z - held.z) > 0.1) Object.assign(held, { x: player.position.x, z: player.position.z, for: 0 });
    else held.for += dt;
    const off = Math.hypot(player.position.x - PLANETARIUM_ORIGIN_X - place.standX, player.position.z - PLANETARIUM_ORIGIN_Z - place.standZ);
    const near = off < THERE || (held.for > HELD_UP && off < NEARLY_THERE);
    // Player one's navigator says whether she is still walking; another child is while she has not stood still.
    const walking = actor.index === 0 ? (this.walker?.walking() ?? false) : held.for <= HELD_UP;
    if (walking && !(near && off >= THERE)) return;
    watcher.going = null;
    if (player.riding || changing) return;
    if (near) this.watchFromPlace(actor, place);
    else if (held.for > HELD_UP && held.tries < 4) {
      // Not of her own accord: somebody was in her way, and is stepping out of it.
      held.tries += 1;
      held.for = 0;
      watcher.going = place;
      this.walkToPlace(actor, place);
    }
  }

  private watchFromPlace(by: Actor, place: PlanetariumSeat, atOnce = false): void {
    const { room } = this;
    const { player } = by;
    if (!room) return;
    const watcher = this.watchers.of(by);
    const from = { x: player.position.x, z: player.position.z, yaw: player.facing };
    player.beginRide(watcher.holder);
    player.ridesInChair = place.kind === 'space';
    player.ridePosture = 'listening';
    watcher.seat = place;
    watcher.arrived = false;
    if (place.kind === 'space' && !atOnce) {
      watcher.turn = { ...from, done: 0 };
      this.updateTurn(watcher, place, 0);
      return;
    }
    player.setRidePose(PLANETARIUM_ORIGIN_X + place.x, PLANETARIUM_FLOOR_Y, PLANETARIUM_ORIGIN_Z + place.z, place.yaw);
    this.raiseCurtain(room, watcher);
  }

  /** Round to face the projector, square in her space, and then the show. */
  private updateTurn(watcher: Watcher, place: PlanetariumSeat, dt: number): void {
    const { room } = this;
    const { turn } = watcher;
    if (!turn || !room) return;
    turn.done = Math.min(1, turn.done + dt / TURN_SECONDS);
    const eased = smoothstep(0, 1, turn.done);
    watcher.actor.player.setRidePose(
      lerp(turn.x, PLANETARIUM_ORIGIN_X + place.x, eased),
      PLANETARIUM_FLOOR_Y,
      lerp(turn.z, PLANETARIUM_ORIGIN_Z + place.z, eased),
      turn.yaw + angleDelta(turn.yaw, place.yaw) * eased,
    );
    if (turn.done < 1) return;
    watcher.turn = null;
    this.raiseCurtain(room, watcher);
  }

  /**
   * She is in her place: her view goes up into the dome. With one player it is
   * `Game`'s to take there ({@link onWatch}). With two, each child's own half
   * is drawn through the show's camera (`ActorScreen.claimCamera`), and both
   * watching are in the one show: one picture of it, full screen.
   */
  private raiseCurtain(room: NonNullable<Planetarium['room']>, watcher: Watcher): void {
    const { actor } = watcher;
    // A show already running for the other child is joined as it is, not begun again.
    const running = this.host !== null && this.host !== actor;
    const screen = this.players.shared ? actor.screen : null;
    if (screen) {
      // Her own view goes up into the dome, as one player's does, and the show has her picture from there.
      const { camera } = room.show;
      watcher.sweep.into(camera, () => {
        watcher.letGo = screen.claimCamera({ camera, vehicle: room.show });
        watcher.arrived = true;
      });
    } else if (actor.index === 0) this.onWatch(room.show.camera);
    else watcher.arrived = true;
    this.chooseHost();
    if (running) return;
    this.askWhereFrom();
  }

  /** Whose the card's buttons are: player one's while she watches, else the first child who is watching. */
  private chooseHost(): void {
    let host: Actor | null = null;
    for (const actor of this.players.all) {
      if (this.watchers.peek(actor)?.seat) {
        host = actor;
        break;
      }
    }
    // A child who is being asked whose sky it is to be is let answer.
    const { host: asked } = this;
    if (this.asking && asked && this.watchers.peek(asked)?.seat) host = asked;
    // The card is in the half of the child whose it is while she alone watches; on the whole screen when both do, or one plays.
    let watching = 0;
    for (const actor of this.players.all) if (this.watchers.peek(actor)?.seat) watching += 1;
    const pane = host && this.players.shared && watching === 1 ? (host.screen?.overlay() ?? null) : null;
    this.room?.hud?.words.moveTo(pane, host !== null && host.index > 0);
    this.questionFor(host)?.moveTo(pane);
    if (host === this.host) return;
    this.hostGives?.();
    this.hostGives = null;
    this.host = host;
    // Player one works the card as she works every screen; another child with her own use button (Next) and second button (Back).
    const screen = host && host.index > 0 ? host.screen : null;
    if (screen) {
      this.hostGives = screen.takeControls({
        press: () => {
          if (!this.asking && !this.room?.show.next()) this.leaveShow(host!);
        },
        // From the first part: back to whose sky it is, as player one's Back.
        second: () => {
          if (!this.asking && this.room?.show.back() === false) this.askWhereFrom();
        },
      });
    }
  }

  /** Whose sky it is to be: the dark dome behind the question, and nothing moving on. Asked of the child whose show it is, on her own screen. */
  private askWhereFrom(): void {
    const { room } = this;
    if (!room) return;
    room.show.start();
    // No screen to ask on (a check): the show, over Britain.
    const question = this.questionFor(this.host);
    this.asking = question !== null;
    question?.ask('where');
  }

  /** The place is settled: curtain up. */
  private begin(): void {
    this.questionFor(this.host)?.ask(null);
    this.asking = false;
    this.room?.show.start();
    // The other child may have sat down while it was asked: the card is whose it would have been.
    if (this.players.shared) this.chooseHost();
  }

  /** The browser is asked, on her press and at no other time; the show goes on whatever it says. */
  private showWhereSheIs(module: PlanetariumRoomModule, by?: Actor): void {
    const asked = this.who(by);
    const seat = asked && this.watchers.peek(asked)?.seat;
    this.questionFor(asked)?.ask('finding');
    void module.whereSheIs().then((place) => {
      // She may have left and gone meanwhile.
      if (!seat || !asked || this.watchers.peek(asked)?.seat !== seat || !this.asking) return;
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

  /**
   * The show is over, or `by` has had enough: out of her place, free to go.
   * The lights come back when nobody is left watching. Player one where
   * nobody is named; everybody watching with `everyone` (the show has ended).
   * `cut`: something else has her, or she has been put somewhere else, so her
   * view does not come home by itself from the dome.
   */
  leaveShow(by: Actor | null = this.who(), everyone = false, cut = false): void {
    if (everyone) {
      for (const actor of this.players.all) this.leaveShow(actor);
      return;
    }
    const watcher = by && this.watchers.peek(by);
    const seat = watcher?.seat;
    if (!by || !watcher || !seat) return;
    const { player } = by;
    watcher.seat = null;
    watcher.turn = null;
    watcher.arrived = false;
    if (by === this.host && this.asking) {
      this.questionFor(by)?.ask(null);
      this.asking = false;
    }
    if (player.riding && player.rideHolder === watcher.holder) player.endRide({ x: PLANETARIUM_ORIGIN_X + seat.standX, y: PLANETARIUM_FLOOR_Y, z: PLANETARIUM_ORIGIN_Z + seat.standZ });
    if (this.players.shared && by.screen) {
      if (this.room) watcher.sweep.outOf(this.room.show.camera, cut);
      watcher.letGo?.();
      watcher.letGo = null;
    } else if (by.index === 0) this.onWatch(null);
    this.chooseHost();
    if (!this.host) this.room?.hud?.words.show(false);
  }

  /** `Game`, every frame player one watches with the screen to herself: is the view at the dome yet? */
  viewArrived(arrived: boolean): void {
    const first = this.who();
    const watcher = first && this.watchers.peek(first);
    // With two players her half is through the show's camera at once (`raiseCurtain`): `Game`'s own view is not asked.
    if (watcher && !this.players.shared) watcher.arrived = arrived && watcher.seat !== null;
  }

  private updateShow(room: NonNullable<Planetarium['room']>, context: FrameContext): void {
    const { dt } = context;
    let on = false;
    let arrived = false;
    let lone: Watcher | null = null;
    let count = 0;
    for (const actor of this.players.all) {
      const watcher = this.watchers.peek(actor);
      if (!watcher) continue;
      const { player } = actor;
      // Something else ended the ride.
      if (watcher.seat && player.rideHolder !== watcher.holder) this.leaveShow(actor, false, true);
      if (watcher.seat) this.updateTurn(watcher, watcher.seat, dt);
      if (!watcher.seat) continue;
      // Her own way out, where the card is not hers to press: her hop or her way-out keys. (Player one with the card has the screen's own Back.)
      if (actor !== this.host || actor.index > 0) {
        const controls = actor.controls ?? (actor.index === 0 ? context.input : null);
        if (controls && !watcher.turn && (controls.justPressed('cancel') || controls.justPressed('menu') || controls.justPressed('jump'))) {
          this.leaveShow(actor);
          continue;
        }
      }
      if (watcher.turn) continue;
      on = true;
      arrived ||= watcher.arrived;
      count += 1;
      lone = watcher;
    }
    this.lights = Math.min(1, Math.max(0, this.lights + (on ? -dt : dt) / LIGHTS_SECONDS));
    room.content.setLights(this.lights);
    const { show, hud } = room;
    show.dim(1 - this.lights);
    if (!on) {
      room.content.raiseSkyline(1);
      if (this.lights === 1 && show.root.visible) show.stop();
      return;
    }
    // The picture's shape: the whole screen's, or her own half's when she alone watches with two playing.
    const pane = count === 1 && lone && this.players.shared ? (lone.actor.screen?.overlay() ?? null) : null;
    const aspect = pane && pane.clientHeight > 0 ? pane.clientWidth / pane.clientHeight : typeof window === 'undefined' ? 1 : window.innerWidth / Math.max(1, window.innerHeight);
    if (hud) show.aside = hud.words.aside;
    if (!show.update(dt, arrived && !this.asking, aspect)) {
      this.leaveShow(null, true);
      return;
    }
    room.content.raiseSkyline(show.level);
    hud?.words.say(show.card, show.at === show.parts - 1);
    hud?.words.show(arrived && !this.asking);
  }

  /**
   * **The lights go down only in the watching child's half.** Before picture
   * `index` is drawn (`game/views/worldScope.ts`; with two pictures only), a
   * child who is in the room and not watching has the house lights up and no
   * night on the dome; `null`, after the last picture, puts back what the
   * frame left. With nobody watching, or every picture's child watching,
   * nothing is touched.
   */
  lightsInPicture(index: number | null): void {
    const { room } = this;
    if (!room) return;
    if (this.litForPicture) {
      this.litForPicture = false;
      room.content.setLights(this.lights);
      room.show.dim(1 - this.lights);
      room.show.root.visible = true;
      room.content.raiseSkyline(room.show.level);
    }
    if (index === null || this.lights === 1) return;
    const actor = this.players.at(index);
    const watcher = actor && this.watchers.peek(actor);
    if (watcher?.seat && !watcher.turn) return;
    // Only a show that is up is taken down for her picture, and put back after the last one.
    if (!room.show.root.visible) return;
    this.litForPicture = true;
    room.content.setLights(1);
    room.show.dim(0);
    room.show.root.visible = false;
    room.content.raiseSkyline(1);
  }
  private litForPicture = false;

  /** Behind a child once she looks up at the dome: not drawn or moved while every child in the room does. */
  private updateAudience(audience: Audience, dt: number): void {
    // The child the audience minds its manners round: the first in the room who is on her feet.
    let minded: Watcher | null = null;
    let seen = false;
    for (const actor of this.players.all) {
      if (!this.isInside(actor.player)) continue;
      const watcher = this.watchers.of(actor);
      if (watcher.seat && watcher.arrived) continue;
      seen = true;
      if (!watcher.seat) minded ??= watcher;
    }
    audience.root.visible = seen;
    if (!seen) return;
    if (!minded) {
      audience.update(dt, null);
      return;
    }
    const { player } = minded.actor;
    const [x, z] = [player.position.x - PLANETARIUM_ORIGIN_X, player.position.z - PLANETARIUM_ORIGIN_Z];
    audience.update(dt, { x, z, heading: minded.going ? Math.atan2(minded.going.standX - x, minded.going.standZ - z) : null });
  }

  // --------------------------------------------------------------- a frame

  update(context: FrameContext): void {
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) visitors[i]!.spaces.update(context.dt);
    if (this.players.shared) for (const actor of this.players.all) this.watchers.peek(actor)?.sweep.update(context.dt);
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
    // The room is alive for anyone in it, and each child in it walks to her own place.
    if (someone && this.room) {
      for (let i = 0; i < visitors.length; i += 1) {
        const visitor = visitors[i]!;
        const actor = visitor.inside ? this.players.of(visitor.player) : null;
        const watcher = actor && this.watchers.peek(actor);
        if (watcher) this.updateGoing(watcher, visitor.spaces.isChanging, context.dt);
      }
      this.updateShow(this.room, context);
      this.updateAudience(this.room.audience, context.dt);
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
    for (const actor of this.players.all) this.watchers.peek(actor)?.from?.dispose();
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
      // Nothing is pressed: a tap on it walks whoever tapped to the door.
      everyone: true,
    };
  }
}
