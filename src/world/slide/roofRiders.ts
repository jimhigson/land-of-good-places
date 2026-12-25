import { Object3D, Quaternion, Vector3 } from 'three';
import { BUILDING_HALF_X, BUILDING_HALF_Z, BUILDING_WALL_THICKNESS, NPC_RADIUS } from '../../core/constants';
import { clamp01, Rng, smoothstep, turnTowards } from '../../core/mathUtils';
import { NPC_WALK_SPEED, type NpcCharacter } from '../../entities/npc/NpcCharacter';
import { forEachDrawnPart } from '../../entities/npc/npcAvatar';
import { npcView } from '../../entities/npc/simLod';
import { RIDE_RECLINE } from '../../entities/ridePose';
import { CROWD_SLIDER_GROUPS, type Physics } from '../../physics/Physics';
import { lowestUnderside } from '../../entities/Player';
import { BALL_PIT_RADIUS } from '../building/ballPitSize';
import { BALL_PIT_X, BALL_PIT_Z, CASTLE_WALL_HEIGHT, castleToWorld, worldToCastle } from '../building/layout';
import { CHUTE_ENVELOPE, SlideFrame, troughFloorAt, type SlideRide } from '../building/SlideRide';
import { faceOnGround, upFor } from '../up';
import { slideLandingSpot } from './landing';
import { CASTLE_SLIDE_STEPS, stepsWalk } from './steps';
import {
  REST_BIN,
  SLIDE_AT_REST_FOR,
  SLIDE_BOARD_AT,
  SLIDE_FLIGHT_PATIENCE,
  SLIDE_GIVE_UP,
  SLIDE_LANDED_SPEED,
  SLIDE_STILL_SPEED,
  TROUGH_REST_MARGIN,
} from './rideEnds';
import { MAX_ON_THE_ROOF, ROOF_SLIDE_OFTEN, type RoofPassenger, type RoofSlideService } from './roofService';
import { SLIDE_TUNING, SlideBody } from './SlideBody';

/** What the riders need of the castle, answered by `Building`. */
export interface RoofRidersOptions {
  readonly physics: Physics;
  /** The ginormous slide, as built: the chute they go down. */
  readonly slide: SlideRide;
  /** The castle's front door, world metres: `castleEntranceBand()`'s middle, where the portal takes children in. */
  readonly door: { readonly x: number; readonly y: number; readonly z: number };
  /** Where the front door puts a child out: `Building.wayOut`. */
  wayOut(): { readonly x: number; readonly y: number; readonly z: number; readonly facing: number };
  /** True while she is on the ginormous slide. */
  playerOnSlide(): boolean;
  /** The floor a child at (x, z) with her feet near `y` stands on — under the slide, never on it (`Building.groundNear`). */
  floorUnder(x: number, z: number, y: number): number;
}

type Phase =
  | 'in' // through the door, into the lobby
  | 'climb' // out of sight, climbing the castle's stairs
  | 'emerge' // waiting for nobody to be looking at the top of the stairs
  | 'roof' // walking about the roof
  | 'look' // at the battlements, looking out (and waving)
  | 'wait' // at the foot of the slide's steps, for the chute to be clear
  | 'steps' // up them
  | 'hop' // off the platform into the top of the chute
  | 'slide'; // down it

interface Rider {
  readonly character: NpcCharacter;
  readonly ticket: number;
  phase: Phase;
  /** Seconds into this phase, or left of it — see each phase. */
  timer: number;
  /** Her feet, as the script last put them. */
  readonly at: Vector3;
  /** The way she faces, as the pose was last written. */
  facing: number;
  /** Roof cells still to walk through, in order, and which of them is next. */
  path: number[];
  leg: number;
  /** The roof cell she is at, or last reached. */
  cell: number;
  /** Look-outs over the battlements still to visit before the slide. */
  visits: number;
  /** Whether this look-out has her waving. */
  waving: boolean;
  /** Seconds this look-out lasts, all told. */
  lookFor: number;
  /** The hop up into the chute: from her feet on the roof, to her feet lying in it. */
  readonly from: Vector3;
  readonly to: Vector3;
  /** On the slide: seconds going nowhere, out of the mouth, and at rest in the balls. */
  still: number;
  flight: number;
  resting: number;
}

/** A square metre of the roof deck a child can stand on, and the way out over the battlements from it. */
interface RoofCell {
  /** Castle-local plan position. */
  readonly x: number;
  readonly z: number;
  /** Her feet there, world metres: on the deck as its solid is. */
  readonly feet: Vector3;
  /** Metres to the battlements' inner face. */
  readonly edge: number;
  /** The yaw that looks out over the nearest battlement. */
  readonly out: number;
  /** Clear cells beside it, a step away. */
  readonly next: number[];
}

interface RoofGraph {
  readonly cells: readonly RoofCell[];
  /** Where she comes up onto the roof: the clear cell furthest from every battlement, so the swap happens out of sight of the ground. */
  readonly arrival: number;
  /** Where she starts up the slide's steps from: the clear cell nearest their foot. */
  readonly boarding: number;
  /** Cells by the battlements, where she is seen from the park. */
  readonly lookouts: readonly number[];
}

/**
 * **The crowd up on the castle's roof, and down the ginormous slide** — the
 * ride's half of `RoofSlideTrip`. Jim, 19 Dec 2026: *"NPCs should slide down
 * the slide from the top of the castle from time to time, and also be seen
 * walking around the roof of the castle from outside (and then sliding
 * down)"*.
 *
 * A child at the castle's front door holding a ticket is the ride's until she
 * is lying still in the ball pit:
 *
 * 1. **In at the door**, a step into the lobby, where the portal has always
 *    taken children in to the castle — and out of sight, under the castle,
 *    for the seconds it takes to climb its stairs. There is no way up the
 *    outside of the castle to walk, so this is the one swap, and it is made
 *    where nobody can see it.
 * 2. **Up onto the roof** when nobody is looking at the top of the stairs
 *    (`npcView`, the one owner of what the camera sees for the crowd): the
 *    cell of the roof furthest from its battlements, hidden from the ground.
 * 3. **About the roof**, to two or three places by the battlements, where she
 *    is seen from the park, looking out and sometimes waving. The roof is
 *    walked over its clear cells — asked of the physics world, so the
 *    pavilion, the planters and the turrets are walked round, not through.
 * 4. **Up the slide's steps** (`slide/steps.ts`) to the platform over the
 *    south battlement, and a hop off it into the top of the chute.
 * 5. **Down the slide as the body the physics slides** (`SlideBody`) — hers,
 *    the same pieces, joints, push and pull, made from this child's drawn
 *    self — out of the mouth, into the balls, until she is lying still.
 *
 * Scripted throughout (`NpcCharacter.beginScripted`), the Sky Cruiser's way.
 * One of the crowd on the chute at a time, and none while she is on it; the
 * crowd's sliders never meet hers (`CROWD_SLIDER_GROUPS`).
 */
export class RoofRiders implements RoofSlideService {
  readonly door: { readonly x: number; readonly z: number };
  private readonly options: RoofRidersOptions;
  private readonly physics: Physics;
  private readonly slide: SlideRide;
  private readonly riders: Rider[] = [];
  /** Tickets given and not yet given back: true once the ride has her. */
  private readonly tickets = new Map<number, boolean>();
  private readonly done = new Set<number>();
  private nextTicket = 1;
  /** Undefined until first asked for; null when this castle's roof cannot be ridden. */
  private roof: RoofGraph | null | undefined = undefined;
  /** The crowd's one body on the chute. */
  private readonly body: SlideBody;
  /** Who it is, while one of the crowd is on the chute — or on her way up into it. */
  private slider: Rider | null = null;
  /** The door's middle, in the castle's own frame. */
  private readonly doorLocal = new Vector3();
  /** Up the slide's steps, world metres: where she starts, their foot, their top, the platform. */
  private readonly steps: readonly Vector3[];
  /** A step into the lobby from the door's middle, where she is lost from sight. */
  private readonly inside = new Vector3();
  /** Out of sight under the castle, where she climbs its stairs. */
  private readonly hidden = new Vector3();
  /** Seeded, so the roof is walked the same way on every reload. */
  private readonly rng = new Rng(ROOF_SEED);
  /** The seat she lies in, for `SlideBody.board`: the chute's frame at her feet. Never in the scene. */
  private readonly seat = new Object3D();
  private readonly frame = new SlideFrame();
  private readonly here = new Vector3();
  private readonly going = new Vector3();
  private readonly lying = new Quaternion();
  private readonly turn = new Quaternion();
  private readonly tangent = new Vector3();

  constructor(options: RoofRidersOptions) {
    this.options = options;
    this.physics = options.physics;
    this.slide = options.slide;
    this.door = { x: options.door.x, z: options.door.z };
    this.body = new SlideBody(options.physics, options.slide, SLIDE_TUNING, CROWD_SLIDER_GROUPS);
    this.steps = stepsWalk(CASTLE_SLIDE_STEPS).map((p) => castleToWorld(_local.set(p.x, CASTLE_WALL_HEIGHT + p.y, p.z), new Vector3()));
    worldToCastle(_v.set(options.door.x, options.door.y, options.door.z), this.doorLocal);
    castleToWorld(_local.set(this.doorLocal.x, this.doorLocal.y, this.doorLocal.z - INTO_THE_LOBBY), this.inside);
    castleToWorld(_local.set(this.doorLocal.x, HIDDEN_BELOW, this.doorLocal.z - INTO_THE_LOBBY - 1), this.hidden);
  }

  welcomes(x: number, z: number, playerX: number, playerZ: number): boolean {
    if (this.roof === null) return false;
    // Only with her near enough to watch — unless a developer asked to see it
    // (`?roofSlide=often`), maybe through a `/view` camera, wherever she is.
    if (!ROOF_SLIDE_OFTEN && Math.hypot(playerX - this.door.x, playerZ - this.door.z) > WATCHED_WITHIN) return false;
    if (Math.hypot(x - this.door.x, z - this.door.z) > (ROOF_SLIDE_OFTEN ? OFTEN_START_RADIUS : START_RADIUS)) return false;
    // In front of the castle, in a cone out from its door, so the straight
    // walk there passes no tower and no wall.
    worldToCastle(_v.set(x, this.options.door.y, z), _local);
    const ahead = _local.z - BUILDING_HALF_Z;
    return ahead > IN_FRONT && ahead > FRONT_CONE * Math.abs(_local.x - this.doorLocal.x);
  }

  join(): number | null {
    if (this.roofGraph() === null) return null;
    if (this.tickets.size >= MAX_ON_THE_ROOF) return null;
    const ticket = this.nextTicket;
    this.nextTicket += 1;
    this.tickets.set(ticket, false);
    return ticket;
  }

  finished(ticket: number): boolean {
    if (this.done.delete(ticket)) return true;
    return !this.tickets.has(ticket);
  }

  leave(ticket: number): void {
    this.tickets.delete(ticket);
    this.done.delete(ticket);
    const rider = this.riders.find((r) => r.ticket === ticket);
    if (rider) this.letGo(rider);
  }

  wave(ticket: number): number {
    for (const rider of this.riders) {
      if (rider.ticket !== ticket) continue;
      if (rider.phase !== 'look' || !rider.waving) return 0;
      // Up as she gets there, and down again before she turns away.
      return clamp01(Math.min((rider.lookFor - rider.timer) / WAVE_EASE, (rider.timer - LOOK_STILL_AFTER_WAVE) / WAVE_EASE));
    }
    return 0;
  }

  /** Each child the ride has, by what she is doing — for instruments. */
  phases(): readonly string[] {
    return this.riders.map((r) => r.phase);
  }

  /** The children it has, for instruments (`HANDOFF-npc-roof-slide.md`'s probe). */
  get carrying(): readonly NpcCharacter[] {
    return this.riders.map((r) => r.character);
  }

  /**
   * Once a frame, after the castle's own update (her ride on the slide) and
   * before the crowd's (which commits each child's pose): take up the
   * children waiting at the door, and walk, hide, climb and slide the rest.
   */
  carry(characters: readonly NpcCharacter[], dt: number): void {
    if (dt <= 0) return;
    if (this.tickets.size === 0 && this.riders.length === 0) return;
    for (const character of characters) {
      const ticket = (character.driver as Partial<RoofPassenger>).roofTicket;
      if (ticket === null || ticket === undefined || this.tickets.get(ticket) !== false) continue;
      this.take(character, ticket);
    }
    for (let i = this.riders.length - 1; i >= 0; i -= 1) {
      const rider = this.riders[i];
      if (!rider) continue;
      const ticket = (rider.character.driver as Partial<RoofPassenger>).roofTicket;
      if (ticket !== rider.ticket) this.leave(rider.ticket);
      else this.step(rider, dt);
    }
  }

  /** Everyone back to the park: the castle is going. */
  dispose(): void {
    for (const rider of [...this.riders]) this.letGo(rider);
    this.tickets.clear();
    this.done.clear();
    this.body.leave();
  }

  // ------------------------------------------------------------------ steps

  private take(character: NpcCharacter, ticket: number): void {
    this.tickets.set(ticket, true);
    character.beginScripted();
    const rider: Rider = {
      character,
      ticket,
      phase: 'in',
      timer: 0,
      at: new Vector3().copy(character.position),
      facing: Math.atan2(this.inside.x - character.position.x, this.inside.z - character.position.z),
      path: [],
      leg: 0,
      cell: -1,
      visits: 0,
      waving: false,
      lookFor: 0,
      from: new Vector3(),
      to: new Vector3(),
      still: 0,
      flight: 0,
      resting: 0,
    };
    this.riders.push(rider);
  }

  private step(rider: Rider, dt: number): void {
    const character = rider.character;
    switch (rider.phase) {
      case 'in': {
        if (!this.walkTo(rider, this.inside, dt, NPC_WALK_SPEED)) return;
        // Gone in, as every child going into the castle goes: and out of
        // sight, under it, climbing.
        character.body.setEnabled(false);
        rider.at.copy(this.hidden);
        character.setScriptedPose(rider.at.x, rider.at.y, rider.at.z, rider.facing, 0);
        rider.phase = 'climb';
        rider.timer = this.rng.range(CLIMB_MIN, CLIMB_MAX);
        return;
      }

      case 'climb': {
        rider.timer -= dt;
        if (rider.timer > 0) return;
        rider.phase = 'emerge';
        rider.timer = 0;
        return;
      }

      case 'emerge': {
        rider.timer += dt;
        const roof = this.roofGraph();
        if (!roof) return this.outOfTheDoor(rider);
        const top = roof.cells[roof.arrival]!;
        const busy = this.riders.some((r) => r !== rider && r.cell === roof.arrival);
        if (busy || this.seen(top.feet)) {
          // Nobody ever sees her appear: given long enough without a moment
          // unwatched, she changes her mind and comes back out of the door.
          if (rider.timer > EMERGE_PATIENCE) this.outOfTheDoor(rider);
          return;
        }
        rider.at.copy(top.feet);
        rider.cell = roof.arrival;
        rider.facing = top.out;
        character.setScriptedPose(rider.at.x, rider.at.y, rider.at.z, rider.facing, 0);
        // Solid up there, as everybody is: held where she is put.
        character.body.setEnabled(true);
        rider.visits = this.rng.int(VISITS_MIN, VISITS_MAX);
        this.nextWalk(rider, roof);
        return;
      }

      case 'roof': {
        const roof = this.roofGraph();
        if (!roof) return this.outOfTheDoor(rider);
        const index = rider.path[rider.leg];
        if (index === undefined) {
          this.arrive(rider, roof);
          return;
        }
        const cell = roof.cells[index]!;
        if (!this.walkTo(rider, cell.feet, dt, NPC_WALK_SPEED * ROOF_PACE)) return;
        rider.cell = index;
        rider.leg += 1;
        if (rider.leg >= rider.path.length) this.arrive(rider, roof);
        return;
      }

      case 'look': {
        const roof = this.roofGraph();
        if (!roof) return this.outOfTheDoor(rider);
        const cell = roof.cells[rider.cell]!;
        rider.facing = turnTowards(rider.facing, cell.out, TURN_SPEED * dt);
        character.setScriptedPose(rider.at.x, rider.at.y, rider.at.z, rider.facing, 0);
        rider.timer -= dt;
        if (rider.timer > 0) return;
        rider.visits -= 1;
        this.nextWalk(rider, roof);
        return;
      }

      case 'wait': {
        // Facing the top of the chute, until it is clear of the crowd and of her.
        this.slide.pointAt(this.boardingT(), this.here);
        rider.facing = turnTowards(rider.facing, Math.atan2(this.here.x - rider.at.x, this.here.z - rider.at.z), TURN_SPEED * dt);
        character.setScriptedPose(rider.at.x, rider.at.y, rider.at.z, rider.facing, 0);
        if (this.slider !== null || this.options.playerOnSlide()) return;
        this.slider = rider;
        rider.phase = 'steps';
        rider.leg = 0;
        rider.cell = -1;
        rider.path = [];
        return;
      }

      case 'steps': {
        const next = this.steps[rider.leg];
        if (next) {
          if (this.walkTo(rider, next, dt, NPC_WALK_SPEED * ROOF_PACE)) rider.leg += 1;
          return;
        }
        rider.phase = 'hop';
        rider.timer = 0;
        rider.from.copy(rider.at);
        // To just over where she will lie: `board` lays her exactly.
        const t = this.boardingT();
        this.slide.frameAt(t, this.frame);
        rider.to.copy(this.frame.position).addScaledVector(this.frame.up, HOP_LANDS_ABOVE);
        this.slide.tangentAt(t, this.tangent);
        rider.facing = Math.atan2(this.tangent.x, this.tangent.z);
        character.body.setEnabled(false);
        return;
      }

      case 'hop': {
        rider.timer += dt;
        const u = Math.min(1, rider.timer / HOP_SECONDS);
        const s = smoothstep(0, 1, u);
        rider.at.lerpVectors(rider.from, rider.to, s);
        upFor(rider.at.x, rider.at.y, rider.at.z, _up);
        rider.at.addScaledVector(_up, Math.sin(Math.PI * u) * HOP_ARC);
        // Tucked up, holding on, as she sits on any ride: a cannonball into
        // the chute. A child in a wheelchair has moved out of it to get on, as
        // she does onto every ride, and it folds away (`NpcCharacter.animate`).
        this.seat.position.copy(rider.at);
        faceOnGround(this.seat, rider.facing);
        character.setScriptedSeat(rider.at.x, rider.at.y, rider.at.z, rider.facing, this.seat.quaternion, 'seated');
        if (u < 1) return;
        // Down she goes. Even if the player has got onto the slide in the
        // second the hop took: their bodies never meet (`CROWD_SLIDER_GROUPS`).
        this.board(rider);
        this.body.drive(dt);
        return;
      }

      case 'slide':
        this.ride(rider, dt);
        return;
    }
  }

  /**
   * **Could anybody see a child appear standing at `feet`?** Only if it is on
   * screen (`npcView`, the crowd's one owner of that) and the camera has a
   * clear line to some of her — her shins or her head — past everything
   * solid. From the park below, the battlements hide the middle of the roof;
   * from a camera up level with it, they do not. Nobody has drawn the park
   * lately (a headless step): nobody is looking.
   */
  private seen(feet: Readonly<Vector3>): boolean {
    const eye = npcView.eye;
    if (!eye) return false;
    upFor(feet.x, feet.y, feet.z, _up);
    for (const height of SIGHT_HEIGHTS) {
      const x = feet.x + _up.x * height;
      const y = feet.y + _up.y * height;
      const z = feet.z + _up.z * height;
      if (!npcView.onScreen(x, y, z, EMERGE_RADIUS)) continue;
      if (this.physics.sweepClear(SIGHT_RAY, eye.x, eye.y, eye.z, x, y, z, { people: false })) return true;
    }
    return false;
  }

  /** Arrived where she was walking on the roof: a look-out over the battlements, or the top of the slide. */
  private arrive(rider: Rider, roof: RoofGraph): void {
    if (rider.cell === roof.boarding && rider.visits <= 0) {
      rider.phase = 'wait';
      return;
    }
    rider.phase = 'look';
    rider.timer = this.rng.range(LOOK_MIN, LOOK_MAX);
    rider.lookFor = rider.timer;
    rider.waving = this.rng.chance(WAVE_CHANCE);
  }

  /**
   * On to the next look-out, or — none left — to the top of the slide. With
   * another of the crowd already at the top or going there, one more look-out
   * first: two never stand on the one spot, and the slide has no queue.
   */
  private nextWalk(rider: Rider, roof: RoofGraph): void {
    let goal = roof.boarding;
    if (rider.visits <= 0 && this.takenByAnother(rider, roof, roof.boarding)) rider.visits = 1;
    if (rider.visits > 0 && roof.lookouts.length > 0) {
      // Somewhere else along the battlements, and not where another of the
      // crowd is standing or going.
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const pick = roof.lookouts[this.rng.int(0, roof.lookouts.length - 1)]!;
        if (pick === rider.cell) continue;
        if (this.takenByAnother(rider, roof, pick)) continue;
        goal = pick;
        break;
      }
      if (goal === roof.boarding) rider.visits = 0;
    }
    rider.path = routeOver(roof, rider.cell, goal);
    rider.leg = 0;
    rider.phase = 'roof';
  }

  private takenByAnother(rider: Rider, roof: RoofGraph, cell: number): boolean {
    const there = roof.cells[cell]!;
    for (const other of this.riders) {
      if (other === rider) continue;
      const theirs = other.path[other.path.length - 1] ?? other.cell;
      const at = roof.cells[theirs];
      if (at && Math.hypot(at.x - there.x, at.z - there.z) < APART) return true;
    }
    return false;
  }

  /**
   * One frame of walking her towards `target` at `speed`, turning as she
   * goes; `true` once she is there.
   */
  private walkTo(rider: Rider, target: Vector3, dt: number, speed: number): boolean {
    _v.subVectors(target, rider.at);
    const away = _v.length();
    const most = speed * dt;
    if (away <= most) {
      rider.at.copy(target);
      rider.character.setScriptedPose(rider.at.x, rider.at.y, rider.at.z, rider.facing, speed);
      return true;
    }
    rider.at.addScaledVector(_v, most / away);
    if (Math.hypot(_v.x, _v.z) > 1e-4) rider.facing = turnTowards(rider.facing, Math.atan2(_v.x, _v.z), TURN_SPEED * dt);
    rider.character.setScriptedPose(rider.at.x, rider.at.y, rider.at.z, rider.facing, speed);
    return false;
  }

  /** How far down the chute she is laid to set off: as the ride lays her (`Building.boardGiantSlide`), her length and a little. */
  private boardingT(span = TYPICAL_SPAN): number {
    return Math.min(1, (span + SLIDE_BOARD_AT) / this.slide.length);
  }

  /**
   * **Laid in the top of the chute, as she is drawn, and her body made**:
   * the chute's frame along her (`SlideRide.lyingFrameAt`), lying back as
   * every rider of it lies (`RIDE_RECLINE`), lifted just clear of the trough
   * under the lowest of her drawn self, and from there `SlideBody` has her —
   * the pieces it makes of the player, from this child's drawn parts.
   */
  private board(rider: Rider): void {
    const character = rider.character;
    const avatar = character.avatar;
    // Measured lying down in her own ride frame, as `Player.restingUnderside`
    // measures her: laid with no turn but the recline, so a point's offset from
    // where she is laid is already (−across, up, along).
    character.setScriptedSeat(rider.at.x, rider.at.y, rider.at.z, rider.facing, RECLINE_TURN, 'reclined');
    avatar.rig.root.updateMatrixWorld(true);
    const at = rider.at;
    const underside = lowestUnderside(
      (visit) =>
        forEachDrawnPart(avatar, (node, geometry) => {
          const position = geometry.getAttribute('position');
          if (!position) return;
          for (let i = 0; i < position.count; i += 1) {
            _v.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld).sub(at);
            visit(-_v.x, _v.y, _v.z);
          }
        }),
      troughFloorAt,
      REST_BIN,
    );
    let span = 0;
    for (const point of underside) span = Math.max(span, -point.along);
    // Then laid where `Building.layInChute` lays her: her whole length on the
    // chute, along its chord, lifted clear of the trough under every point of her.
    const t = this.boardingT(span);
    const frame = this.slide.lyingFrameAt(t, span, this.frame);
    const lift = this.slide.restLift(frame, t, underside, TROUGH_REST_MARGIN);
    this.here.copy(frame.position).addScaledVector(frame.up, Number.isFinite(lift) ? lift : 0);
    this.slide.tangentAt(t, this.tangent);
    const yaw = Math.atan2(this.tangent.x, this.tangent.z);
    frame.orientation(this.lying);
    this.turn.copy(this.lying).multiply(RECLINE_TURN);
    character.setScriptedSeat(this.here.x, this.here.y, this.here.z, yaw, this.turn, 'reclined');
    avatar.rig.root.updateMatrixWorld(true);
    this.seat.position.copy(this.here);
    this.seat.quaternion.copy(this.lying);
    this.seat.updateMatrixWorld(true);
    const rig = avatar.rig;
    this.body.board(t, 0, {
      group: this.seat,
      root: rig.root,
      head: rig.head,
      leftLeg: rig.leftLeg,
      rightLeg: rig.rightLeg,
      drawnParts: (visit) => forEachDrawnPart(avatar, visit),
      bends: false,
    });
    this.body.follow();
    rider.at.copy(this.here);
    rider.phase = 'slide';
    rider.still = 0;
    rider.flight = 0;
    rider.resting = 0;
  }

  /**
   * **One frame down the slide** — `Building.advanceRide`'s, for her body:
   * where the step left it, ended at rest in the balls (or stuck or thrown,
   * which nothing should do), drawn where its middle is, and driven on.
   */
  private ride(rider: Rider, dt: number): void {
    const body = this.body;
    if (!body.sliding) {
      this.land(rider);
      return;
    }
    body.follow();
    rider.still = body.speed < SLIDE_STILL_SPEED ? rider.still + dt : 0;
    if (body.out) {
      rider.flight += dt;
      rider.resting = body.speed < SLIDE_LANDED_SPEED ? rider.resting + dt : 0;
      if (rider.resting >= SLIDE_AT_REST_FOR || rider.flight > SLIDE_FLIGHT_PATIENCE) {
        this.land(rider);
        return;
      }
    } else {
      rider.flight = 0;
      rider.resting = 0;
      const thrown = body.offLine > CHUTE_ENVELOPE.halfWidth + CHUTE_ENVELOPE.above;
      if (rider.still > SLIDE_GIVE_UP || thrown) {
        console.warn(
          `the ginormous slide: ${rider.character.name} was ${thrown ? 'thrown out' : 'stuck'} ${(body.t * this.slide.length).toFixed(1)} m down; put her in the balls`,
        );
        this.land(rider);
        return;
      }
    }
    body.pose(this.here, this.lying);
    this.turn.copy(this.lying).multiply(RECLINE_TURN);
    this.slide.tangentAt(body.t, this.tangent);
    rider.at.copy(this.here);
    rider.character.setScriptedSeat(this.here.x, this.here.y, this.here.z, Math.atan2(this.tangent.x, this.tangent.z), this.turn, 'reclined');
    body.drive(dt);
  }

  /**
   * **Off the slide, in the balls**: where her body came to rest, stood up on
   * the pit's floor facing the way she was going — or, if the ride ended in
   * the chute, past its mouth in the balls (`slideLandingSpot`), the way hers
   * does. Handed back to her own driver there.
   */
  private land(rider: Rider): void {
    let heading: number;
    if (this.body.sliding && this.body.out) {
      this.body.position(this.here);
      this.body.velocity(this.going);
      this.slide.tangentAt(1, this.tangent);
      heading = Math.hypot(this.going.x, this.going.z) > 0.1 ? Math.atan2(this.going.x, this.going.z) : Math.atan2(this.tangent.x, this.tangent.z);
    } else {
      this.intoTheBalls(this.here);
      heading = Math.atan2(this.tangent.x, this.tangent.z);
    }
    this.body.leave();
    if (this.slider === rider) this.slider = null;
    const y = this.options.floorUnder(this.here.x, this.here.z, this.here.y);
    rider.character.setScriptedPose(this.here.x, y, this.here.z, heading, 0);
    this.finish(rider);
  }

  /** Past the chute's mouth, in the balls — `slide/landing.ts`'s spot. Leaves the mouth's tangent in {@link tangent}. */
  private intoTheBalls(target: Vector3): Vector3 {
    this.slide.pointAt(1, target);
    this.slide.tangentAt(1, this.tangent);
    const spot = slideLandingSpot(target.x, target.z, this.tangent.x, this.tangent.z, { x: BALL_PIT_X, z: BALL_PIT_Z, radius: BALL_PIT_RADIUS });
    return target.set(spot.x, target.y, spot.z);
  }

  /** Back out of the front door, the way every child leaves the castle, and done. */
  private outOfTheDoor(rider: Rider): void {
    const out = this.options.wayOut();
    rider.character.setScriptedPose(out.x, out.y, out.z, out.facing, 0);
    if (this.slider === rider) this.slider = null;
    this.finish(rider);
  }

  /** Handed back to her own driver, wherever the script left her. */
  private finish(rider: Rider): void {
    const index = this.riders.indexOf(rider);
    if (index >= 0) this.riders.splice(index, 1);
    if (this.tickets.delete(rider.ticket)) this.done.add(rider.ticket);
    rider.character.endScripted();
  }

  /**
   * Back to the park, now — her ticket is gone. From the slide, into the
   * balls; from anywhere else (the roof, under the castle), out of the front
   * door: never left on the roof, which has no way down she can walk.
   */
  private letGo(rider: Rider): void {
    if (rider.phase === 'slide' || this.slider === rider) {
      if (this.body.sliding) this.land(rider);
      else {
        this.intoTheBalls(this.here);
        const y = this.options.floorUnder(this.here.x, this.here.z, this.here.y);
        rider.character.setScriptedPose(this.here.x, y, this.here.z, rider.facing, 0);
        if (this.slider === rider) this.slider = null;
        this.finish(rider);
      }
    } else {
      this.outOfTheDoor(rider);
    }
    this.done.delete(rider.ticket);
  }

  // ------------------------------------------------------------------ the roof

  /**
   * **The castle's roof as somewhere to walk**, worked out the first time a
   * child is going up: every square metre of the deck a child stands clear
   * on, asked of the physics world as it stands — so whatever is drawn on the
   * roof (the pavilion, the planters, the turrets) is walked round because it
   * is solid, not because this file knows it is there. Null, said once, if
   * no clear floor is within reach of the slide's steps on this park.
   */
  private roofGraph(): RoofGraph | null {
    if (this.roof !== undefined) return this.roof;
    this.roof = buildRoofGraph(this.physics);
    if (!this.roof) console.warn("the castle roof: nowhere to stand at the foot of the slide's steps; the crowd stays off the roof on this park");
    return this.roof;
  }
}

/** A clear route between two roof cells, over their neighbours, the cells to walk through after `from`. Straight to `to` if there is none. */
function routeOver(roof: RoofGraph, from: number, to: number): number[] {
  if (from < 0 || from === to) return [to];
  const previous = new Int32Array(roof.cells.length).fill(-1);
  previous[from] = from;
  const queue = [from];
  for (let head = 0; head < queue.length; head += 1) {
    const at = queue[head]!;
    if (at === to) break;
    for (const next of roof.cells[at]!.next) {
      if (previous[next] !== -1) continue;
      previous[next] = at;
      queue.push(next);
    }
  }
  if (previous[to] === -1) return [to];
  const path: number[] = [];
  for (let at = to; at !== from; at = previous[at]!) path.push(at);
  return path.reverse();
}

function buildRoofGraph(physics: Physics): RoofGraph | null {
  const halfWall = BUILDING_WALL_THICKNESS / 2;
  const faceX = BUILDING_HALF_X - halfWall;
  const faceZ = BUILDING_HALF_Z - halfWall;
  const reachX = faceX - EDGE_KEEP;
  const reachZ = faceZ - EDGE_KEEP;
  const columns = Math.floor((2 * reachX) / CELL) + 1;
  const rows = Math.floor((2 * reachZ) / CELL) + 1;
  const x0 = -((columns - 1) * CELL) / 2;
  const z0 = -((rows - 1) * CELL) / 2;
  const deck = new Vector3();
  const index = new Int32Array(columns * rows).fill(-1);
  const cells: RoofCell[] = [];
  for (let i = 0; i < columns; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const x = x0 + i * CELL;
      const z = z0 + j * CELL;
      castleToWorld(_local.set(x, CASTLE_WALL_HEIGHT, z), deck);
      const up = upFor(deck.x, deck.y, deck.z, _up);
      // The deck as its solid is, under her: not the pavilion's roof or a
      // planter's top, which are not somewhere to walk.
      const floor = physics.groundBelow(deck.x + up.x * LOOK_DOWN_FROM, deck.y + up.y * LOOK_DOWN_FROM, deck.z + up.z * LOOK_DOWN_FROM, LOOK_DOWN_FROM + 1, { people: false });
      if (!floor) continue;
      _v.set(floor.x - deck.x, floor.y - deck.y, floor.z - deck.z); // flat-ok: a 3-D offset from the drawn deck to the floor found, measured along the local up on the next line; no height in it
      if (Math.abs(_v.dot(up)) > DECK_TOLERANCE) continue;
      const feet = new Vector3(floor.x, floor.y, floor.z).addScaledVector(up, FEET_OFF_THE_DECK);
      if (!physics.standsClear(ROOF_BODY, feet.x, feet.y, feet.z, { people: false })) continue;
      const toX = faceX - Math.abs(x);
      const toZ = faceZ - Math.abs(z);
      const outLocal = toX < toZ ? _out.set(Math.sign(x) || 1, 0, 0) : _out.set(0, 0, Math.sign(z) || 1);
      castleToWorld(_local.set(x + outLocal.x, CASTLE_WALL_HEIGHT, z + outLocal.z), _v);
      index[i * rows + j] = cells.length;
      cells.push({ x, z, feet, edge: Math.min(toX, toZ), out: Math.atan2(_v.x - deck.x, _v.z - deck.z), next: [] });
    }
  }
  for (let i = 0; i < columns; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const here = index[i * rows + j]!;
      if (here < 0) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= columns || nj >= rows) continue;
        const there = index[ni * rows + nj]!;
        if (there >= 0) cells[here]!.next.push(there);
      }
    }
  }
  if (cells.length === 0) return null;

  // Where she starts up the slide's steps from: the cell nearest their foot.
  const foot = stepsWalk(CASTLE_SLIDE_STEPS)[0]!;
  let boarding = -1;
  let nearest = Infinity;
  cells.forEach((cell, at) => {
    const d = Math.hypot(cell.x - foot.x, cell.z - foot.z);
    if (d < nearest) {
      nearest = d;
      boarding = at;
    }
  });
  if (boarding < 0 || nearest > STEPS_REACH) return null;

  // Everything she can walk to from there, and nothing she cannot.
  const reached = new Uint8Array(cells.length);
  reached[boarding] = 1;
  const queue = [boarding];
  for (let head = 0; head < queue.length; head += 1) {
    for (const next of cells[queue[head]!]!.next) {
      if (reached[next]) continue;
      reached[next] = 1;
      queue.push(next);
    }
  }
  let arrival = boarding;
  const lookouts: number[] = [];
  cells.forEach((cell, at) => {
    if (!reached[at]) return;
    if (cell.edge > cells[arrival]!.edge) arrival = at;
    if (cell.edge < LOOKOUT_EDGE && at !== boarding) lookouts.push(at);
  });
  return { cells, arrival, boarding, lookouts };
}

const _v = /* @__PURE__ */ new Vector3();
const _local = /* @__PURE__ */ new Vector3();
const _up = /* @__PURE__ */ new Vector3();
const _out = /* @__PURE__ */ new Vector3();
/** Lying back, as every rider of the slide lies: `ridePose.ts`'s recline, about her own left-right axis. */
const RECLINE_TURN = /* @__PURE__ */ new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), RIDE_RECLINE);

/** Seeds the roof's own dice. */
const ROOF_SEED = 0x2007f;
/** The player must be this near the door for anybody to go up, metres: near enough to see the roof and the slide. */
const WATCHED_WITHIN = 70;
/** Only a child this near the door thinks of going up, metres: a straight walk. */
const START_RADIUS = 40;
/** …and from this far, `?roofSlide=often`. */
const OFTEN_START_RADIUS = 70;
/** In front of the castle by at least this, metres past its front wall. */
const IN_FRONT = 1.5;
/** …and within a cone out from the door: metres in front for every metre to the side. */
const FRONT_CONE = 0.5;
/**
 * A step into the lobby from the door's middle, metres: where she is lost
 * from sight. Her held body stays clear of the lobby's back wall
 * (`Building.addLobbyBackWall`, 1.8 m in; the door's middle is 0.85 m in).
 */
const INTO_THE_LOBBY = 0.4;
/**
 * Where under the castle she is kept while she climbs, metres in its own frame
 * (its ground-floor deck is 0): well into the ground, which the deck stands at
 * most ~1.7 m clear of at the facade, so nothing of her, her label or her
 * shadow reaches the surface.
 */
const HIDDEN_BELOW = -8;
/** Seconds climbing the castle's stairs, out of sight. */
const CLIMB_MIN = 6;
const CLIMB_MAX = 10;
/** How round a child is, for "is anybody looking at her", metres. */
const EMERGE_RADIUS = 0.6;
/** Where on her a camera might see: her shins and her head, metres up. */
const SIGHT_HEIGHTS = [0.3, 1.2] as const;
/** How thick a line of sight is, metres: thin, but never through a crack. */
const SIGHT_RAY = 0.04;
/** Seconds waiting for a moment nobody is looking at the top of the stairs, before she comes back out of the door instead. */
const EMERGE_PATIENCE = 30;
/** Look-outs over the battlements she visits, at least and at most. */
const VISITS_MIN = 2;
const VISITS_MAX = 3;
/** Seconds at a look-out. */
const LOOK_MIN = 2.5;
const LOOK_MAX = 5;
/** Chance she waves at a look-out. */
const WAVE_CHANCE = 0.6;
/** She stops waving with this many seconds of the look-out left, and just looks. */
const LOOK_STILL_AFTER_WAVE = 0.8;
/** Seconds her arm takes to go up, or down. */
const WAVE_EASE = 0.35;
/** A stroll on the roof, against her walking pace. */
const ROOF_PACE = 0.75;
/** How fast she turns, radians a second. */
const TURN_SPEED = 6;
/** Two of the crowd on the roof keep this far apart in where they go, metres. */
const APART = 3;
/** One square of the roof, metres. */
const CELL = 1;
/** Her middle is kept this far in from the battlements' inner face, metres. */
const EDGE_KEEP = NPC_RADIUS + 0.3;
/** A look-out is a cell this near the battlements, metres. */
const LOOKOUT_EDGE = EDGE_KEEP + 0.6;
/** How she is asked whether she stands clear on a cell: a child, a little wide, so a straight step to the next cell is clear too. */
const ROOF_BODY = { radius: NPC_RADIUS + 0.05, height: 1.9 } as const;
/** From how high over the deck it is looked for, metres. */
const LOOK_DOWN_FROM = 1.5;
/** How far the deck's solid may be from the drawn deck and still be the deck, metres. */
const DECK_TOLERANCE = 0.25;
/** Her feet over the deck, metres: a skin and a little, so the deck is not in her way. */
const FEET_OFF_THE_DECK = 0.03;
/** The furthest the clear cell she waits on may be from where the slide's steps are started up, metres: two cells. */
const STEPS_REACH = 2;
/** Seconds of the hop off the platform into the chute. */
const HOP_SECONDS = 0.8;
/** How high the hop rises over the straight line, metres. */
const HOP_ARC = 0.5;
/** About how long one of the crowd is, lying down, metres: where to wait and hop to, before she is measured. */
const TYPICAL_SPAN = 1.2;
/** The hop lands this far over the trough's centre line, metres: about where she will lie. */
const HOP_LANDS_ABOVE = 0.3;
