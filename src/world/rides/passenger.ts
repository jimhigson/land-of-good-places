import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { Player, RideExit, RideHolder } from '../../entities/Player';
import type { Actor } from '../players';
import { aboard, type Boarding } from './aboard';

/** What a ride says of the seat it gives a second child. */
export interface PassengerSeat {
  /** What has her, as the ride's own holder says it ("a big ride", "the coaster"): the same ride, so the same words. */
  readonly holding: string;
  /** The vehicle itself: the same object the first child's boarding names. */
  readonly vehicle: object;
  /** Where her feet go this frame, and the seat's whole turn; answers its yaw. */
  seat(at: Vector3, turn: Quaternion): number;
  /** Where she is put down, whenever she gets off: somewhere she can walk from. */
  exit(): RideExit;
  /**
   * The outside view of everybody aboard, if the ride has one of its own,
   * **kept up by the ride for as long as she is in this seat**: her own
   * picture too, should the first child get off and leave her to ride on.
   */
  readonly outside?: PerspectiveCamera;
  /** …and how it is fitted to the shape of her picture ({@link Boarding.fit}). */
  fit?(shape: number): void;
  /** She is off (told last, with her on her feet). */
  left?(): void;
}

/**
 * **A second child in a seat of a vehicle another child's ride is running**
 * (Jim, 1 Jan 2027: *"Both in the same vehicle: full screen, outside view of
 * both"*). The ride goes on being run for the child who boarded it first; this
 * is the other one, sat in a seat of the same vehicle and carried with it.
 *
 * She is held as every rider is (`Player.beginRide`), so she cannot walk off
 * a moving train, and she is given back the same ways: her own leave button
 * ({@link Boarding.end}), `Player.letGo`, or the ride saying {@link off} when
 * it is over. Her pets ride in her backpack: the seat beside the first child
 * is hers.
 *
 * Her screen is told through `aboard` as any rider's is. While the first
 * child is aboard the same vehicle the two have one picture from outside; if
 * the first child gets off and she stays, her picture is still the ride's from
 * outside, or else her own follow camera's, watching her ride.
 */
export class Passenger {
  readonly by: Actor;
  readonly boarding: Boarding;
  private readonly place: PassengerSeat;
  private on = true;
  private readonly holder: RideHolder;

  constructor(by: Actor, place: PassengerSeat) {
    this.by = by;
    this.place = place;
    this.holder = { holding: place.holding, letGo: () => this.off(), companion: 'in her backpack' };
    by.player.beginRide(this.holder);
    this.boarding = aboard.board(by, { camera: place.outside ?? null, vehicle: place.vehicle, showsHer: true, passenger: true, end: () => this.off(), ...(place.outside ? { outside: place.outside } : {}), ...(place.fit ? { fit: place.fit } : {}) });
    this.carry();
  }

  /** Whether she is still in her seat. */
  get riding(): boolean {
    return this.on;
  }

  get player(): Player {
    return this.by.player;
  }

  /** A frame, after the vehicle has moved: she is in her seat. */
  carry(): void {
    if (!this.on) return;
    const facing = this.place.seat(AT, TURN);
    this.by.player.setRideFrame(AT, TURN, facing);
  }

  /**
   * **Handed straight on to another holder** (out of the balloon's basket
   * under her own parachute): she is not put down in between, and her seat
   * here is free.
   */
  handOn(next: RideHolder): void {
    if (!this.on) return;
    this.on = false;
    aboard.leave(this.by, this.boarding);
    this.by.player.beginRide(next);
    this.place.left?.();
  }

  /** Off, now: put down at the ride's way out. Safe to call twice. */
  off(): void {
    if (!this.on) return;
    this.on = false;
    const { player } = this.by;
    aboard.leave(this.by, this.boarding);
    if (player.rideHolder === this.holder) player.endRide(this.place.exit());
    this.place.left?.();
  }
}

const AT = /* @__PURE__ */ new Vector3();
const TURN = /* @__PURE__ */ new Quaternion();
