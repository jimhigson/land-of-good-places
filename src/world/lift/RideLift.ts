import { Group, Quaternion, Vector3 } from 'three';
import { GROUND_SPHERE_RADIUS } from '../parkSize';
import type { Player, RideExit } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { createRideLift, type RideLiftModel } from '../../art/models/rideLift';
import type { LiftPanelSource, LiftPanelState } from '../building/liftRide';
import { pressAction, type InteractZone } from '../interact';
import type { Actor } from '../players';
import { lawnOffLevel, liftFromGround, standOnSphere, terrainHeight, tiltToSphere } from '../terrain';
import { Lift, type LiftDeps, type LiftStep, type LiftStop } from './Lift';
import { liftDoorOpenness, LIFT_COMING_SECONDS, LIFT_STEP_SECONDS, smoothstep01 } from './phases';
import {
  RIDE_LIFT_CALL_SPEED,
  RIDE_LIFT_DOOR_HALF_WIDTH,
  RIDE_LIFT_FLOOR_OVER_LAWN,
  RIDE_LIFT_HALF_DEPTH,
  RIDE_LIFT_HALF_WIDTH,
  RIDE_LIFT_SPEED,
  RIDE_LIFT_STAND_OUT,
} from './rideLiftDimensions';

/**
 * **A lift beside a ride's stairs** — Jim, 19 Dec 2026: *"rides will need a
 * lift up where they have stairs to get in, re-using lift code from before,
 * but without multi-floors, ie floors all in the same space."*
 *
 * The hotel's and the castle's lifts are portals: their floors are spaces
 * hundreds of metres apart and nothing travels. Here both stops are in the
 * park, a few metres over each other, so **the car really climbs**: a glass
 * shaft (`art/models/rideLift.ts`), a car she is seen rising in, and sliding
 * doors at the bottom and the top. Everything else — the call button, the
 * panel, being drawn in and stepped out, her companion behind her, letting
 * go — is the one lift (`lift/Lift.ts`) the hotel and the castle ride on.
 *
 * ## Solid, and never a trap
 *
 * The shaft is one filled box (`Physics.solid`, `'box'`, round every drawn
 * part of it): solid from every side, doors and all, the way a lift shaft is.
 * She is never *inside* it on her own feet — the ride glides her in through
 * the open doors and steps her out of them, posed, as every lift here does —
 * so there is no hollow middle for anyone to be stuck in. Where she stands to
 * call it, and where she is stepped out to, is {@link RIDE_LIFT_STAND_OUT}
 * from the shaft's face: her radius and room to spare, at each stop.
 *
 * ## Who rides it
 *
 * Anyone may: walk up to either door and the panel offers to call it. Her in
 * her wheelchair (`Player.usesWheelchair`) is walked to it and carried by it
 * ({@link carry}) wherever the stairs would have been her way up or down.
 */

/** One of a ride lift's two stops. */
export interface RideLiftStop extends LiftStop {
  /** 0 the bottom, 1 the top. */
  readonly index: 0 | 1;
  /** The stop's floor, in the lift's own frame (metres over the bottom stop's). */
  readonly y: number;
}

/** Where a ride lift stands, and the two places it serves. */
export interface RideLiftSite {
  /** For a message: "the Skyride's entry lift". */
  readonly what: string;
  /**
   * A point on the shaft's middle line, world, **as the station draws it** —
   * at any height up the station's own vertical there. Its foot is the lift's
   * own to find ({@link rideLiftFoot}), down the planet's up through this
   * point, not the site's.
   */
  readonly middle: { readonly x: number; readonly y: number; readonly z: number };
  /** A point the top door faces, drawn at the middle's own height: the lift is turned by it. */
  readonly towards: { readonly x: number; readonly y: number; readonly z: number };
  /** The deck the top door opens on, at the door's sill, world: the lift rises to it. */
  readonly topSill: { readonly x: number; readonly y: number; readonly z: number };
  /** What the panel calls each stop. */
  readonly bottomName: string;
  readonly topName: string;
  /** Is a world point up where the top door lets her out (the deck it serves), rather than below it? */
  isUp(x: number, y: number, z: number): boolean;
  /**
   * Where somebody on the ground who asked to be up there is taken instead:
   * the Skyride's way out is no way in, so a tap on it, or on a car standing at
   * it, takes her up to where the cars are boarded. Left out where the deck is
   * the one to board from.
   */
  readonly boardAt?: () => { readonly x: number; readonly y: number; readonly z: number } | null;
  /** Is a world point on the stairs between the ground and that deck — neither up nor down? */
  onStairs(x: number, y: number, z: number): boolean;
  /**
   * A point off the lift's middle, drawn, on the side the crowd keeps to at
   * its doors ({@link RideLift.asideAt}): away from the track. Left out where
   * none of the crowd rides.
   */
  readonly outer?: { readonly x: number; readonly y: number; readonly z: number };
}

/**
 * **One of the crowd in the lift** ({@link RideLift.takeGuest}): how far
 * through her trip she is, and where that puts her. The ride she is on
 * (`coaster/cruiserRiders.ts`) reads her pose from it every frame.
 */
export interface LiftGuest {
  readonly from: RideLiftStop;
  readonly to: RideLiftStop;
  /** Seconds since the car was at her stop: null while it is still coming. */
  t: number | null;
  readonly at: Vector3;
  facing: number;
  /** How fast she is moving on her own wheels, metres a second. */
  pace: number;
  /** She is out at the far door, and the lift has let her go. */
  done: boolean;
}

/** Seconds one of the crowd takes from beside the door into the car, or out of it: a stroll. */
const GUEST_STEP_SECONDS = 1.6;
/** How far to the side of a door the crowd waits, and is let out: her standing at the door, and one of them, and a little. */
const ASIDE = 1.6;
/** …and so how fast she rolls, for her wheels. */
const GUEST_PACE = (RIDE_LIFT_HALF_DEPTH + RIDE_LIFT_STAND_OUT + ASIDE) / GUEST_STEP_SECONDS / 1.3;

const _local = /* @__PURE__ */ new Vector3();
const _world = /* @__PURE__ */ new Vector3();
const _dir = /* @__PURE__ */ new Vector3();
const _untilt = /* @__PURE__ */ new Quaternion();

/**
 * **Where the bottom stop's floor stands: down the planet's up through the
 * shaft's middle as the station draws it, on the highest lawn under the
 * shaft** — measured square to that up (`terrain.ts`'s `lawnOffLevel`, over a
 * circle round the footprint), so no lawn stands proud of its floor and the
 * side the ground falls away on is met by the buried plinth. A kerb over it
 * ({@link RIDE_LIFT_FLOOR_OVER_LAWN}), so the car's floor is never in the
 * lawn's plane. This is the one owner; both stations ask.
 *
 * **Down the up, never down the world-`y` column under `middle`'s (x, z).** A
 * station's verticals are the planet's, so sixty metres out the column leans
 * 16° off them: a foot a metre over or under where the station was drawn slid
 * 0.27 m sideways, towards or away from the park's middle, and on seed 0
 * (restart 0) that stood the Rail Race's shaft in its tower. Nor the highest
 * *world* `y` over its corners: that is mostly the planet, not the ground —
 * eighty metres out the sphere alone falls 0.35 m a metre, and the highest
 * corner stood the floor half a metre over the lawn at its bottom door
 * (`check:exits`, 19 Dec 2026).
 */
export function rideLiftFoot(middle: { readonly x: number; readonly y: number; readonly z: number }, into: Vector3): Vector3 {
  // Along the planet's up through `middle` every coordinate from the planet's
  // middle scales together, so a few rounds of "scale to the ground's height
  // in the column reached" settle on the lawn (as `railRace/station.ts`'s
  // platform end does).
  let x = middle.x;
  let z = middle.z;
  for (let round = 0; round < 3; round += 1) {
    // flat-ok: y + R is the coordinate from the planet's middle, which scales with x and z along its radial
    const scale = (GROUND_SPHERE_RADIUS + terrainHeight(x, z)) / (GROUND_SPHERE_RADIUS + middle.y);
    x = middle.x * scale;
    z = middle.z * scale;
  }
  const over = lawnOffLevel(x, z, 0, Math.hypot(RIDE_LIFT_HALF_WIDTH, RIDE_LIFT_HALF_DEPTH)).over;
  return liftFromGround(x, z, over + RIDE_LIFT_FLOOR_OVER_LAWN, into);
}

/** How far out of a door, and to either side of it, standing counts as at it — the call button's reach. */
const DOOR_REACH_OUT = RIDE_LIFT_STAND_OUT + 0.6;
const DOOR_REACH_ACROSS = RIDE_LIFT_HALF_WIDTH;
/** How far over or under a stop's floor her feet may be and still be at its doors: not on the ground under a deck. */
const DOOR_REACH_UP = 1.0;
/** Seconds the doors take to slide shut before the car moves, and open as it arrives. */
const DOORS_SLIDE_SECONDS = 0.35;
/** Her stride stepping in and out: the step's length over its time (`phases.ts`). */
const STEP_STRIDE = (RIDE_LIFT_HALF_DEPTH + RIDE_LIFT_STAND_OUT) / LIFT_STEP_SECONDS;

export class RideLift extends Lift<RideLiftStop> {
  readonly site: RideLiftSite;
  /** The lift, stood in the park: add it to the scene. */
  readonly root: Group;
  private readonly model: RideLiftModel;
  /** The top stop's floor over the bottom's, metres. */
  readonly rise: number;

  /** The stop the car is at, or making for. */
  private carStop: RideLiftStop;
  /** The car's floor in the shaft, metres over the bottom stop's. */
  private carY = 0;
  /** When, in the call's `coming` seconds, the empty car reached her: null until it has. */
  private carCameAt: number | null = null;
  /** A ride asked of it on her behalf ({@link carry}): where to, and who to tell. */
  /** One of the crowd it is carrying, or null: it carries one person at a time. */
  private guest: LiftGuest | null = null;
  /** Which way across the lift the crowd keeps to: its own +X or −X. */
  private readonly asideSign: 1 | -1;
  private autopilot: { readonly to: RideLiftStop; readonly done: (arrived: boolean) => void } | null = null;

  constructor(physics: Physics, site: RideLiftSite, deps: LiftDeps) {
    const root = new Group();
    root.name = `ride-lift:${site.what}`;
    rideLiftFoot(site.middle, root.position);
    // Turned so its +Z (out of the top door) is the station's own drawn way
    // to the deck, laid in the plane square to the lift's up: the turn
    // `standOnSphere` then tilts, so it is measured untilted.
    const p = root.position;
    tiltToSphere(p.x, p.y, p.z, _untilt).invert();
    // flat-ok: a world direction between two drawn points, untilted into the lift's own frame on this line
    _dir.set(site.towards.x - site.middle.x, site.towards.y - site.middle.y, site.towards.z - site.middle.z).applyQuaternion(_untilt);
    root.rotation.y = Math.atan2(_dir.x, _dir.z);
    // Stood on the local up at its foot, whole: 3 m across, it is far under
    // the reach a drawing is bent at (`geo/warp.ts`).
    standOnSphere(root);
    root.updateMatrixWorld(true);
    const rise = root.worldToLocal(_local.set(site.topSill.x, site.topSill.y, site.topSill.z)).y;
    const stops: readonly RideLiftStop[] = [
      { index: 0, name: site.bottomName, glyph: 'G', y: 0 },
      { index: 1, name: site.topName, glyph: '1', y: rise },
    ];
    super(site.what, stops, deps);
    this.site = site;
    this.rise = rise;
    this.carStop = stops[0]!;
    // The root built above is the one shown.
    this.root = root;
    this.asideSign = site.outer && root.worldToLocal(_local.set(site.outer.x, site.outer.y, site.outer.z)).x < 0 ? -1 : 1;
    this.model = createRideLift(rise);
    root.add(this.model.root);
    root.updateMatrixWorld(true);
    // Solid as one box round the shaft as drawn — filled: nobody is ever inside it on foot.
    physics.solidPart(this.model.shaft, this.model.solids.box, 'box', site.what);
    // Its ball on the roof, as drawn: the box's top is the roof's.
    physics.solidPart(this.model.shaft, this.model.solids.ball, 'hull', site.what);
    this.placeCar();
  }

  // ------------------------------------------------------ what others ask

  /** Where she stands at stop `index` to call it, and is stepped out to: world. */
  standAt(index: 0 | 1, into = new Vector3()): Vector3 {
    const out = index === 1 ? 1 : -1;
    return this.toWorld(0, this.stops[index]!.y, out * (RIDE_LIFT_HALF_DEPTH + RIDE_LIFT_STAND_OUT), into);
  }

  /** The way she faces stepping out at stop `index`: out of its door. */
  facingOutAt(index: 0 | 1): number {
    return this.worldYaw(index === 1 ? 1 : -1);
  }

  /** Is `(x, y, z)` where the call button is offered at stop `index`? */
  isAtDoors(index: 0 | 1, x: number, y: number, z: number): boolean {
    const local = this.root.worldToLocal(_local.set(x, y, z));
    const out = index === 1 ? local.z - RIDE_LIFT_HALF_DEPTH : -local.z - RIDE_LIFT_HALF_DEPTH;
    // flat-ok: the lift's own frame (stood on the sphere at its site), so local y is height up its shaft
    return out >= 0 && out <= DOOR_REACH_OUT && Math.abs(local.x) <= DOOR_REACH_ACROSS && Math.abs(local.y - this.stops[index]!.y) <= DOOR_REACH_UP;
  }

  /**
   * **Take her to stop `to`, by herself** — for a walk that has brought her to
   * its doors (her wheelchair's way up, `TapNavigator`; her way down off the
   * Skyride): the call is pressed, the floor is pressed, and `done` hears
   * whether she got there (false: she was not at its doors, or was let go).
   * At `to` already, done at once.
   */
  carry(to: 0 | 1, done: (arrived: boolean) => void): boolean {
    const player = this.deps.player();
    const target = this.stops[to]!;
    if (!player) return false;
    const here = this.here();
    if (here === target && !this.ridingUs()) {
      done(true);
      return true;
    }
    if (!here || !this.atDoors(player, here)) return false;
    this.autopilot?.done(false);
    this.autopilot = { to: target, done };
    return true;
  }

  // -------------------------------------------------------------- the crowd

  /** Beside stop `index`'s door, where one of the crowd waits for the car and is let out: world, clear of {@link standAt}. */
  asideAt(index: 0 | 1, into = new Vector3()): Vector3 {
    return this.toWorld(this.asideSign * ASIDE, this.stops[index]!.y, (index === 1 ? 1 : -1) * (RIDE_LIFT_HALF_DEPTH + RIDE_LIFT_STAND_OUT), into);
  }

  /**
   * **Takes one of the crowd from beside stop `from`'s door to beside the
   * other's** — a child in a wheelchair, who never takes the stairs. Null while
   * it has somebody, or while she is in it or has called it: she comes first.
   * Whoever asked moves the child to the guest's pose every frame until it is
   * `done`, or gives her up ({@link dropGuest}).
   */
  takeGuest(from: 0 | 1): LiftGuest | null {
    if (this.guest || this.autopilot || (this.phase !== 'away' && this.phase !== 'waiting')) return null;
    const guest: LiftGuest = { from: this.stops[from]!, to: this.stops[from === 0 ? 1 : 0]!, t: null, at: this.asideAt(from), facing: this.facingOutAt(from) + Math.PI, pace: 0, done: false };
    this.guest = guest;
    return guest;
  }

  /** Lets go of a guest wherever she has got to: beside the door of the stop the car is nearer. Returns where that is. */
  dropGuest(guest: LiftGuest): Vector3 {
    if (this.guest !== guest) return guest.at;
    this.guest = null;
    if (guest.t === null) return guest.at;
    const nearer = Math.abs(guest.to.y - this.carY) < Math.abs(guest.from.y - this.carY) ? guest.to : guest.from; // flat-ok: stop heights in the lift's own frame, up its shaft
    this.carStop = nearer;
    this.carY = nearer.y;
    return this.asideAt(nearer.index, guest.at);
  }

  /** When, in a guest's own seconds, the car sets off, gets there, and she is out: after the doors' 0.7 s and her roll in. */
  private guestTimes(guest: LiftGuest): { readonly off: number; readonly there: number; readonly out: number } {
    const off = LIFT_COMING_SECONDS + GUEST_STEP_SECONDS;
    const there = off + this.travelSeconds(guest.from, guest.to);
    return { off, there, out: there + GUEST_STEP_SECONDS };
  }

  private carryGuest(guest: LiftGuest, dt: number): void {
    if (guest.t === null) {
      this.moveCarTowards(guest.from, RIDE_LIFT_CALL_SPEED * dt);
      if (this.carStop === guest.from && this.carY === guest.from.y) guest.t = 0;
      return;
    }
    guest.t += dt;
    const { off, there, out } = this.guestTimes(guest);
    if (guest.t < off) {
      this.guestStep(guest, guest.from, 1 - smoothstep01((guest.t - LIFT_COMING_SECONDS) / GUEST_STEP_SECONDS), -1);
      guest.pace = guest.t < LIFT_COMING_SECONDS ? 0 : GUEST_PACE;
    } else if (guest.t < there) {
      const seconds = there - off;
      const t = smoothstep01((guest.t - off - DOORS_SLIDE_SECONDS) / (seconds - 2 * DOORS_SLIDE_SECONDS));
      this.carY = guest.from.y + (guest.to.y - guest.from.y) * t; // flat-ok: stop heights in the lift's own frame, up its shaft
      this.toWorld(0, this.carY, 0, guest.at);
      guest.facing = this.facingOutAt(guest.to.index);
      guest.pace = 0;
    } else {
      this.carStop = guest.to;
      this.carY = guest.to.y;
      this.guestStep(guest, guest.to, smoothstep01((guest.t - there) / GUEST_STEP_SECONDS), 1);
      guest.pace = GUEST_PACE;
      if (guest.t < out) return;
      guest.pace = 0;
      guest.done = true;
      this.guest = null;
    }
  }

  /** A guest `out01` of the way from the car's middle to beside `stop`'s door, bent through the doorway; `way` 1 rolling out, −1 in. */
  private guestStep(guest: LiftGuest, stop: RideLiftStop, out01: number, way: 1 | -1): void {
    const out = stop.index === 1 ? 1 : -1;
    const via = 2 * (1 - out01) * out01;
    const end = out01 * out01;
    const x = end * this.asideSign * ASIDE;
    const z = out * (via * (RIDE_LIFT_HALF_DEPTH + RIDE_LIFT_STAND_OUT) + end * (RIDE_LIFT_HALF_DEPTH + RIDE_LIFT_STAND_OUT));
    // Facing along the curve: its own slope there.
    const dx = 2 * out01 * this.asideSign * ASIDE;
    const dz = out * 2 * (1 - out01) * (RIDE_LIFT_HALF_DEPTH + RIDE_LIFT_STAND_OUT);
    if (Math.hypot(dx, dz) > 1e-3) {
      _dir.set(way * dx, 0, way * dz).transformDirection(this.root.matrixWorld);
      guest.facing = Math.atan2(_dir.x, _dir.z);
    }
    this.toWorld(x, stop.y, z, guest.at);
  }

  /** The top of the shaft's posts, over the bottom stop's floor. */
  get top(): number {
    return this.model.top;
  }

  /** Is a world point inside the shaft, or within `margin` of it? */
  encloses(point: Vector3, margin: number): boolean {
    const at = this.root.worldToLocal(_local.copy(point));
    return Math.abs(at.x) < RIDE_LIFT_HALF_WIDTH + margin && Math.abs(at.z) < RIDE_LIFT_HALF_DEPTH + margin && at.y > -margin && at.y < this.model.top + margin; // flat-ok: the lift's own frame, up its shaft
  }

  /** A lift that only brings people down (`RideLiftSite.boardAt`): the Skyride's way out is not called from the ground. */
  get downOnly(): boolean {
    return this.site.boardAt !== undefined;
  }

  /** The 'Lift' tap target at each door: a tap walks her there and calls it, as the castle's does. */
  private get zonePrefix(): string {
    return `${this.site.what}:`;
  }

  /** Who pressed "Call the lift", for the owner of every lift to say whose it is (`RideLifts`); with nobody listening it is player one's call. */
  onCall: ((by?: Actor) => void) | null = null;
  /** Whether its panel is player one's to see: not while the lift is another child's (`RideLifts`). */
  panelHers: (() => boolean) | null = null;

  /** The lift has somebody, is coming for her, or is taking her by itself. */
  get engaged(): boolean {
    return this.autopilot !== null || this.phase === 'coming' || this.ridingUs();
  }

  /** Nothing on the page while the lift is another child's: the panel is player one's. */
  override panelState(): LiftPanelState | null {
    return this.panelHers && !this.panelHers() ? null : super.panelState();
  }

  /**
   * **The same buttons for a child who is not player one**, whose plate is
   * her own, in her own pane (`ui/liftPlate.ts`): what the panel would show
   * were the lift hers, whoever the page's panel is for.
   */
  readonly plate: LiftPanelSource = {
    panelState: () => this.plateState(),
    call: () => this.call(),
    floors: () => this.floors(),
    go: (floor) => this.go(floor),
  };

  private plateState(): LiftPanelState | null {
    return super.panelState();
  }

  /** Is this one of {@link interactZones}' ids? */
  ownsZone(id: string): boolean {
    return id.startsWith(this.zonePrefix);
  }

  interactZones(): InteractZone[] {
    return this.stops.filter((stop) => stop.index === 1 || !this.downOnly).map((stop) => {
      const at = this.toWorld(0, stop.y, (stop.index === 1 ? 1 : -1) * (RIDE_LIFT_HALF_DEPTH + 0.2), new Vector3());
      const stand = this.standAt(stop.index, new Vector3());
      return {
        id: `${this.zonePrefix}${stop.index === 1 ? 'top' : 'bottom'}`,
        label: 'Lift',
        x: at.x,
        y: at.y,
        z: at.z,
        pickRadius: RIDE_LIFT_DOOR_HALF_WIDTH + 0.6,
        standX: stand.x,
        standY: stand.y,
        standZ: stand.z,
        outline: this.model.leaves[stop.index]!,
        // Whoever presses is the one it comes for (`RideLifts.callFor`).
        everyone: true as const,
        actions: () => pressAction('Call the lift', (by) => (this.onCall ? this.onCall(by) : this.call()), 'lift'),
      };
    });
  }

  // --------------------------------------------------------------- the frame

  override update(dt: number): void {
    const player = this.deps.player();
    const here = this.ridingUs() ? null : this.here();
    // Called: the car comes to her, briskly, and only then do the doors open.
    // Not while it has one of the crowd in it: hers is the next trip.
    if (this.guest) this.carryGuest(this.guest, dt);
    if (this.phase !== 'coming') this.carCameAt = null;
    else if (here && this.carCameAt === null && !this.guest) {
      this.moveCarTowards(here, RIDE_LIFT_CALL_SPEED * dt);
      if (this.carStop === here && this.carY === here.y) this.carCameAt = this.phaseT;
    }
    super.update(dt);
    const pilot = this.autopilot;
    if (pilot) {
      if (this.phase === 'waiting') this.call();
      else if (this.phase === 'aboard' && !this.stepping) this.go(pilot.to.index);
      else if (this.phase === 'away' && player && !player.riding) {
        // Walked away, or never got there: never mind.
        this.autopilot = null;
        pilot.done(false);
      }
    }
    if (player && this.ridingUs()) {
      // Seen through the glass: standing in the car, stepping in and out of it.
      player.ridePosture = 'walking';
      player.setScriptedWalk(this.stepping && this.phase !== 'going' ? STEP_STRIDE : 0);
    }
    this.placeCar();
  }

  // ---------------------------------------------------------- the lift's own

  protected override here(): RideLiftStop | null {
    if (this.ridingUs()) return this.carStop;
    const player = this.deps.player();
    if (!player) return null;
    const { x, y, z } = player.position;
    return this.stops.find((stop) => (stop.index === 1 || !this.downOnly) && this.isAtDoors(stop.index, x, y, z)) ?? null;
  }

  protected override atDoors(player: Player, here: RideLiftStop): boolean {
    return this.isAtDoors(here.index, player.position.x, player.position.y, player.position.z);
  }

  /** The doors sliding shut, the climb, and the doors at the other end sliding open. */
  protected override travelSeconds(from: RideLiftStop, to: RideLiftStop): number {
    // flat-ok: stop heights in the lift's own frame, up its shaft
    return 2 * DOORS_SLIDE_SECONDS + Math.abs(to.y - from.y) / RIDE_LIFT_SPEED;
  }

  /** The empty car's trip to her, then the doors' 0.7 s, as every lift's. */
  protected override comingSeconds(_here: RideLiftStop): number {
    return this.carCameAt === null ? Infinity : this.carCameAt + LIFT_COMING_SECONDS;
  }

  protected override boarding(player: Player, here: RideLiftStop): LiftStep {
    const inward = here.index === 1 ? -1 : 1;
    const door = this.toWorld(0, here.y, -inward * RIDE_LIFT_HALF_DEPTH, new Vector3());
    const car = this.toWorld(0, here.y, 0, new Vector3());
    return {
      from: { x: player.position.x, y: player.position.y, z: player.position.z },
      via: { x: door.x, z: door.z },
      to: car,
      facing: this.worldYaw(inward),
    };
  }

  protected override alighting(_player: Player, stop: RideLiftStop): LiftStep {
    const out = stop.index === 1 ? 1 : -1;
    return {
      from: this.toWorld(0, stop.y, 0, new Vector3()),
      via: this.toWorld(0, stop.y, out * RIDE_LIFT_HALF_DEPTH, new Vector3()),
      to: this.standAt(stop.index, new Vector3()),
      facing: this.worldYaw(out),
    };
  }

  /** No portal: the car is there, with her in it. */
  protected override arrive(to: RideLiftStop, arrived: () => void): void {
    this.carStop = to;
    this.carY = to.y;
    arrived();
  }

  /** Let go mid-ride: out at whichever stop the car is nearer, which is where it stops. */
  protected override letOut(_player: Player): RideExit {
    const nearer = this.stops.reduce((best, stop) => (Math.abs(stop.y - this.carY) < Math.abs(best.y - this.carY) ? stop : best));
    this.carStop = nearer;
    this.carY = nearer.y;
    const at = this.standAt(nearer.index, new Vector3());
    return { x: at.x, y: at.y, z: at.z, facing: this.facingOutAt(nearer.index) };
  }

  /** The car climbs (or falls) with her in it, and she stands in it, seen through the glass. */
  protected override travelling(player: Player, _dt: number, _t01: number): void {
    // Still while the doors slide shut, then up (or down), then still while the far doors open.
    const seconds = this.travelSeconds(this.from, this.to);
    const t = smoothstep01((this.phaseT - DOORS_SLIDE_SECONDS) / (seconds - 2 * DOORS_SLIDE_SECONDS));
    // flat-ok: stop heights in the lift's own frame, up its shaft
    this.carY = this.from.y + (this.to.y - this.from.y) * t;
    const at = this.toWorld(0, this.carY, 0, _world);
    player.setRidePose(at.x, at.y, at.z, this.worldYaw(this.to.index > this.from.index ? 1 : -1));
  }

  protected override alighted(_player: Player): void {
    const pilot = this.autopilot;
    if (!pilot) return;
    this.autopilot = null;
    pilot.done(this.carStop === pilot.to);
  }

  /**
   * **How open stop `index`'s doors are**, 0 shut to 1 open: only at the stop
   * the car is standing at, opening once it has come, sliding shut before it
   * moves, and open as it arrives to let her out.
   */
  doorsOpenAt(index: 0 | 1): number {
    if (this.phase === 'going') {
      if (index === this.from.index) return 1 - smoothstep01(this.phaseT / DOORS_SLIDE_SECONDS);
      const opensAt = this.travelSeconds(this.from, this.to) - DOORS_SLIDE_SECONDS;
      return index === this.to.index ? smoothstep01((this.phaseT - opensAt) / DOORS_SLIDE_SECONDS) : 0;
    }
    if (this.guest) return this.guestDoorsAt(this.guest, index);
    if (this.carStop.index !== index) return 0;
    if (this.phase === 'coming') return this.carCameAt === null ? 0 : liftDoorOpenness('coming', this.phaseT - this.carCameAt);
    return this.doorOpenness();
  }

  /** {@link doorsOpenAt} while it carries one of the crowd: the same beats, on her clock. */
  private guestDoorsAt(guest: LiftGuest, index: 0 | 1): number {
    if (guest.t === null) return 0;
    const { off, there } = this.guestTimes(guest);
    if (index === guest.from.index) {
      return guest.t < off ? liftDoorOpenness('coming', guest.t) : 1 - smoothstep01((guest.t - off) / DOORS_SLIDE_SECONDS);
    }
    return smoothstep01((guest.t - (there - DOORS_SLIDE_SECONDS)) / DOORS_SLIDE_SECONDS);
  }

  // ------------------------------------------------------------ internals

  private moveCarTowards(stop: RideLiftStop, step: number): void {
    const gap = stop.y - this.carY;
    this.carY = Math.abs(gap) <= step ? stop.y : this.carY + Math.sign(gap) * step;
    if (this.carY === stop.y) this.carStop = stop;
  }

  /** The car where it is, and each stop's leaves as open as they are. */
  private placeCar(): void {
    this.model.car.position.y = this.carY;
    this.model.doors[0].setOpen(this.doorsOpenAt(0));
    this.model.doors[1].setOpen(this.doorsOpenAt(1));
  }

  /** A point of the lift's own frame, in the world. */
  private toWorld(x: number, y: number, z: number, into: Vector3): Vector3 {
    return this.root.localToWorld(into.set(x, y, z));
  }

  /** The way along the lift's `±Z` faces, as a yaw her `facing` reads. */
  private worldYaw(sign: number): number {
    _dir.set(0, 0, sign).transformDirection(this.root.matrixWorld);
    return Math.atan2(_dir.x, _dir.z);
  }
}
