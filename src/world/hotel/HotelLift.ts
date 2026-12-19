import { companionBehind, type Player, type RideExit, type RideHolder } from '../../entities/Player';
import { LIFT_COMPANION_BACK } from '../liftCompanion';
import type {
  FloorInfo,
  LiftPanelSource,
  LiftPanelState,
} from '../building/liftRide';
import {
  liftDoorOpenness,
  LIFT_COMING_SECONDS,
  LIFT_STEP_SECONDS,
  smoothstep01,
  type LiftPhase,
} from '../lift/phases';
import { HOTEL_FLOORS, LIFT_CAR_X, type HotelRoom } from './layout';

/**
 * The Land Hotel's lift — the first **portal lift**, the exact shape
 * ARCHITECTURE-DECISIONS Decision 3 promises the castle: press floor N, the
 * iris closes, the doors open in floor N's own space, and *no car ever
 * travels anywhere*. It implements the same two-method seam
 * (`floors()` / `go(n)`) the castle's `LiftRide` does, so `ui/LiftPanel.ts`
 * drives it without one edited line — the panel was written against the seam
 * precisely so an implementation like this one could arrive underneath it.
 *
 * The fiction is fifty storeys (Eleri's spec); the panel offers the three a
 * child can press, and while "travelling" the indicator counts storeys past
 * at a rate that makes floor 50 feel properly far away without ever making
 * her wait: the whole ride is under three seconds, and Decision 3's rule —
 * never make a child wait — is why no car exists to be waited for.
 */

/** What the hotel hands its lift. The lift owns phases; the hotel owns space. */
export interface HotelLiftDeps {
  /** The room the player is in, or null when not in the hotel at all. */
  currentRoom(): HotelRoom | null;
  /** Is the player standing in this room's lift alcove reach? */
  atLiftDoors(player: Player): boolean;
  /**
   * Teleport the player to `room`'s lift alcove, behind the iris; `arrived`
   * is called there, once she is in it — and not at all if the lift has let
   * her go by then.
   */
  travelTo(room: HotelRoom, arrived: () => void): void;
  cancelWalk(): void;
  player(): Player | null;
}

/** Seconds the storey counter spends ticking between floors. */
const TRAVEL_SECONDS = 2.2;

export class HotelLift implements LiftPanelSource {
  private phase: LiftPhase = 'away';
  private phaseT = 0;
  private from = HOTEL_FLOORS[0]!;
  private to = HOTEL_FLOORS[0]!;
  private readonly step = { fromX: 0, fromZ: 0, toX: 0, toZ: 0, y: 0 };
  private travelled = false;

  private readonly deps: HotelLiftDeps;

  /** Who has her while she is in the car — see `RideHolder`. */
  private readonly holder: RideHolder = {
    holding: 'the hotel lift',
    letGo: () => this.letGo(),
    // Her companion stands in the car behind her, as in the castle's lift.
    companion: { beside: (seat) => { const player = this.deps.player(); return player !== null && companionBehind(player, LIFT_COMPANION_BACK, seat); } },
  };

  constructor(deps: HotelLiftDeps) {
    this.deps = deps;
  }

  /**
   * True while this lift has her — the hotel's portal asks before it poses her
   * in a new alcove, so a ride she was let off half way never moves her again.
   */
  holds(player: Player): boolean {
    return player.rideHolder === this.holder;
  }

  // -------------------------------------------------------------- the seam

  floors(): readonly FloorInfo[] {
    const room = this.deps.currentRoom();
    const here = room?.liftFloor ?? null;
    const list: FloorInfo[] = [];
    for (let index = HOTEL_FLOORS.length - 1; index >= 0; index -= 1) {
      const floor = HOTEL_FLOORS[index]!;
      list.push({
        index,
        name: floor.name,
        glyph: floor.glyph,
        here: index === here,
        // **Every floor is reachable.** Floor 50 used to refuse without the
        // key, which meant a child who had walked past reception met a dead
        // button with nothing to tell her why. Jim, 7 August 2026: *"go to
        // level 50 before you have your key but not through the door to the
        // room."* The lift is transport; the lock is the suite's own door
        // (`Hotel.checkDoorways`), where the sign explaining it is standing.
        reachable: this.phase === 'aboard',
      });
    }
    return list;
  }

  go(n: number): void {
    if (this.phase !== 'aboard') return;
    const target = HOTEL_FLOORS[Math.max(0, Math.min(HOTEL_FLOORS.length - 1, Math.round(n)))];
    if (!target) return;
    const room = this.deps.currentRoom();
    if (!room) return;
    if (target.room.liftFloor === room.liftFloor) {
      this.beginAlight(room);
      return;
    }
    this.from = HOTEL_FLOORS[room.liftFloor ?? 0] ?? HOTEL_FLOORS[0]!;
    this.to = target;
    this.phase = 'going';
    this.phaseT = 0;
    this.travelled = false;
  }

  // ----------------------------------------------------- the rest of the panel

  panelState(): LiftPanelState | null {
    switch (this.phase) {
      case 'waiting':
        return { mode: 'call', indicator: this.hereName() };
      case 'coming':
        return { mode: 'coming', indicator: 'on its way…' };
      case 'aboard':
        return { mode: 'floors', indicator: this.hereName() };
      case 'going':
        return { mode: 'going', indicator: `${this.tickingFloorName()}…` };
      case 'alighting':
        // The doors are opening on the floor she pressed — the ding.
        return { mode: 'going', indicator: this.hereName(), arrived: true };
      default:
        return null;
    }
  }

  call(): void {
    if (this.phase !== 'waiting') return;
    this.phase = 'coming';
    this.phaseT = 0;
  }

  // ------------------------------------------------- what the alcove shows

  /**
   * **Are the doors open?** 0 shut, 1 wide open — an eased value, so the
   * leaves slide rather than snap.
   *
   * Deliberately a *number* and not the phase itself. The alcove needs one
   * fact — how far apart the leaves are — and handing it the phase would put a
   * copy of this switch statement in `Hotel`, where it would go stale the next
   * time a phase is added. This is Decision 3's seam habit applied one level
   * down: the lift owns when, the room owns what it looks like.
   *
   * Open while she is **in** the car and while she is stepping **out** of it,
   * shut the rest of the time. `coming` eases them open over its last moments
   * so the doors are already parting as she is drawn in, which is what stops
   * the glide looking like she walks through them.
   */
  doorOpenness(): number {
    return liftDoorOpenness(this.phase, this.phaseT);
  }


  /**
   * Which room's alcove the doors and dial belong to right now.
   *
   * While travelling this is the room she is **going to**, because that is the
   * alcove she is about to be standing in: the portal has not fired yet, but
   * the doors that matter are the ones that will open.
   */
  activeRoom(): HotelRoom | null {
    if (this.phase === 'going') return this.to.room;
    return this.deps.currentRoom();
  }

  /**
   * The storey the needle should point at — the same number the indicator
   * already counts through, so the dial and the words can never disagree.
   *
   * Public because the dial above every alcove is driven from it; it was
   * already being computed for {@link tickingFloorName}.
   */
  indicatedStorey(): number {
    if (this.phase === 'going') return this.tickingStorey();
    const room = this.deps.currentRoom();
    return HOTEL_FLOORS[room?.liftFloor ?? 0]?.storey ?? 0;
  }

  // -------------------------------------------------------------- the frame

  update(dt: number): void {
    const player = this.deps.player();
    if (!player) return;

    if (player.riding && !this.ridingUs()) {
      this.phase = 'away';
      return;
    }

    const room = this.deps.currentRoom();
    this.phaseT += dt;

    switch (this.phase) {
      case 'away':
      case 'waiting': {
        if (!room || room.liftZ === null || !this.deps.atLiftDoors(player)) {
          this.phase = 'away';
          return;
        }
        this.phase = 'waiting';
        return;
      }
      case 'coming': {
        // She may wander off while it comes — in which case never mind
        // (the castle lift's own rule). Grabbing her from across the room
        // was the reviewer's first finding on PR #247.
        if (!room || !this.deps.atLiftDoors(player)) {
          this.phase = 'away';
          return;
        }
        if (this.phaseT < LIFT_COMING_SECONDS) return;
        // Doors open; glide her in. The alcove mouth is the via point by
        // construction — the alcove faces the room, so a straight glide from
        // anywhere in reach passes through it.
        this.deps.cancelWalk();
        player.beginRide(this.holder);
        // A lift carries her in her wheelchair, if she uses one (`Player.ridesInChair`).
        player.ridesInChair = player.usesWheelchair;
        this.step.fromX = player.position.x;
        this.step.fromZ = player.position.z;
        this.step.toX = room.originX + LIFT_CAR_X - room.halfX;
        this.step.toZ = room.originZ + (room.liftZ ?? 0);
        this.step.y = player.position.y;
        this.phase = 'aboard';
        this.phaseT = 0;
        return;
      }
      case 'aboard': {
        this.holdInCar(player);
        return;
      }
      case 'going': {
        this.holdInCar(player);
        if (this.phaseT >= TRAVEL_SECONDS && !this.travelled) {
          this.travelled = true;
          // The portal: iris, teleport, new play bounds — the hotel owns all
          // of that; this only asks. Alighting starts when it lands: at the
          // iris's midpoint (`arrived`), not on this line, where the step
          // posed her in the new room from the next frame while the iris had
          // barely begun to close — the castle's lift did the same, and showed
          // the roof garden through a wide-open iris (`liftRide.ts`).
          const room = this.to.room;
          this.deps.travelTo(room, () => this.beginAlight(room));
        }
        return;
      }
      case 'alighting': {
        const t = Math.min(1, this.phaseT / LIFT_STEP_SECONDS);
        const eased = t * t * (3 - 2 * t);
        player.setRidePose(
          this.step.fromX + (this.step.toX - this.step.fromX) * eased,
          this.step.y,
          this.step.fromZ + (this.step.toZ - this.step.fromZ) * eased,
          Math.PI / 2, // facing +X: out of the west-wall alcove, into the room
        );
        if (t >= 1) {
          this.phase = 'away';
          player.endRide({ x: this.step.toX, y: this.step.y, z: this.step.toZ, facing: Math.PI / 2 });
        }
        return;
      }
    }
  }

  // ------------------------------------------------------------- internals

  private ridingUs(): boolean {
    return this.phase === 'aboard' || this.phase === 'going' || this.phase === 'alighting';
  }

  /**
   * Off the lift **now**, wherever it had got to — out of the alcove into the
   * room she is in, the same step-out an ordinary arrival ends on. Before the
   * portal fires that is the room she pressed the button in; after it, the
   * floor she went to.
   */
  private letGo(): void {
    const player = this.deps.player();
    if (!player) return;
    const room = this.deps.currentRoom();
    this.phase = 'away';
    this.travelled = true;
    player.endRide(
      room ? this.stepOut(room, player.position.y) : { x: player.position.x, y: player.position.y, z: player.position.z },
    );
  }

  /**
   * **Where this lift lets her off in `room`**, world metres: the end of the
   * step out of its alcove. The one owner — every ride gets off here, and the
   * hotel names it as a point of the room's open area (`Hotel.openArea`).
   */
  landing(room: HotelRoom): { readonly x: number; readonly z: number } {
    return { x: room.originX + LIFT_CAR_X - room.halfX + 3.4, z: room.originZ + (room.liftZ ?? 0) };
  }

  /** The step out of `room`'s alcove, as an exit — {@link landing}, facing into the room. */
  private stepOut(room: HotelRoom, y: number): RideExit {
    const { x, z } = this.landing(room);
    return { x, y, z, facing: Math.PI / 2 };
  }

  private beginAlight(room: HotelRoom): void {
    const player = this.deps.player();
    if (!player) return;
    const out = this.stepOut(room, player.position.y);
    this.step.fromX = room.originX + LIFT_CAR_X - room.halfX;
    this.step.fromZ = room.originZ + (room.liftZ ?? 0);
    this.step.toX = out.x;
    this.step.toZ = out.z;
    this.step.y = out.y;
    this.phase = 'alighting';
    this.phaseT = 0;
  }

  private holdInCar(player: Player): void {
    // A short glide in, then held at the car spot, facing back into the room.
    const t = Math.min(1, this.phaseT / LIFT_STEP_SECONDS);
    const eased = t * t * (3 - 2 * t);
    player.setRidePose(
      this.step.fromX + (this.step.toX - this.step.fromX) * eased,
      this.step.y,
      this.step.fromZ + (this.step.toZ - this.step.fromZ) * eased,
      Math.PI / 2,
    );
  }

  private hereName(): string {
    const room = this.deps.currentRoom();
    return room ? HOTEL_FLOORS[room.liftFloor ?? 0]?.name ?? 'Lobby' : '';
  }

  /** The storey the indicator shows mid-travel — counting, like a real lift. */
  private tickingStorey(): number {
    const t = Math.min(1, this.phaseT / TRAVEL_SECONDS);
    const from = this.from.storey;
    const to = this.to.storey;
    return Math.round(from + (to - from) * smoothstep01(t));
  }

  /**
   * What that storey is *called*. Storey 0 is the ground floor and says so:
   * `HOTEL_FLOORS` numbers the hotel the British way (see its doc comment), so
   * the number below Floor 1 is 0, and "Floor 0…" is not a thing a lift has
   * ever said to a six-year-old.
   */
  private tickingFloorName(): string {
    const storey = this.tickingStorey();
    return storey === 0 ? 'Ground floor' : `Floor ${storey}`;
  }
}
