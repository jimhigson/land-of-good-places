import type { Object3D, PerspectiveCamera } from 'three';
import type { ParkPlayers } from '../players';
import type { FerrisWorldHooks } from './FerrisWheelRide';

/** What one car's ride wants of the park and its sky, as it last said. */
export interface FlightSky {
  /** How far towards space the sky is taken, 0 to 1. */
  space: number;
  /** The park is there, under her. */
  park: boolean;
  /** The park's own wheel is drawn: not while the ride draws it with her car on it. */
  wheel: boolean;
  /** The places that are not the park are drawn. */
  elsewhere: boolean;
}

/** A child who is on no car: the park as it is. */
const ON_FOOT: Readonly<FlightSky> = { space: 0, park: true, wheel: true, elsewhere: true };

/** One car's ride, as the wheel's share of the screen knows it. */
export interface SharedFlight {
  readonly sky: FlightSky;
  /** Everything the ride draws. */
  readonly group: Object3D;
  /** Its car is built and not yet put away. */
  readonly onScreen: boolean;
  /** Its car is coming round for somebody, or somebody is in it. */
  readonly boarding: boolean;
  /** Whether child `index` is in it. */
  carries(index: number): boolean;
  /** What her picture is drawn through in it, or null before it is built. */
  readonly eye: PerspectiveCamera | null;
}

/**
 * **One wheel, two children** (Jim, 1 Jan 2027: the other child keeps her
 * park in her half). A ride on the wheel takes the park's sky into space,
 * puts the park away above the clouds and draws the wheel itself with her
 * car on it: with one player those are said straight to the park, as they
 * always were, and this is never made.
 *
 * With two, each car's ride says them to its own {@link FlightSky} here, and:
 *
 * - **the frame** ({@link settle}, once the rides have moved) has what every
 *   child can live with: the park is there and goes on while any child is in
 *   it, and the sky is the lowest any child is under. So two children in one
 *   car, who have one picture, have exactly what one player has;
 * - **each picture** ({@link enter}, just before it is drawn; {@link leave}
 *   after the last) has its own child's: her car and her wheel and no other,
 *   the park's own wheel for a child on foot. The sky and the park put away
 *   are the picture's too (`game/views/ferrisScope.ts` asks what to show).
 *
 * It also keeps the park's wheel from being turned for two children at once
 * ({@link mayBring}).
 */
export class WheelShare {
  readonly flights: SharedFlight[] = [];
  /** The picture being drawn is of a child above the clouds: the park is not in it. Only between {@link enter} and {@link leave}. */
  pictureAway = false;
  private readonly real: FerrisWorldHooks;
  private readonly players: ParkPlayers;
  /** A car was on the screen at the last {@link settle}: the park is put back once after the last is gone. */
  private live = false;
  /** Whose car the park's wheel is turning for, or null. */
  private turningFor: SharedFlight | null = null;

  constructor(real: FerrisWorldHooks, players: ParkPlayers) {
    this.real = real;
    this.players = players;
  }

  /** The park, as one car's ride is handed it: what is the picture's is kept here, and the rest is the park's own. */
  hooksFor(flight: SharedFlight): FerrisWorldHooks {
    const { real } = this;
    const { sky } = flight;
    return {
      lightFrom: real.lightFrom,
      poseAtHub: real.poseAtHub,
      carAtThePad: real.carAtThePad,
      bringCar: (kind) => {
        this.turningFor = flight;
        real.bringCar(kind);
      },
      bringingCar: real.bringingCar,
      showWholeWheel: real.showWholeWheel,
      setSpaceFactor: (value) => void (sky.space = value),
      setParkVisible: (visible) => void (sky.park = visible),
      setParkWheelVisible: (visible) => void (sky.wheel = visible),
      setElsewhereVisible: (visible) => void (sky.elsewhere = visible),
      // Not under a child whose own car is coming round, or who is on it.
      standWheelAt: (car) => {
        if (!this.flights.some((other) => other !== flight && other.boarding)) real.standWheelAt(car);
      },
    };
  }

  /** Whether the park's wheel may be turned for `flight` now: not while it is bringing another child's car. */
  mayBring(flight: SharedFlight): boolean {
    const { turningFor } = this;
    if (turningFor && turningFor !== flight && (!turningFor.boarding || turningFor.onScreen)) this.turningFor = null;
    return this.turningFor === null || this.turningFor === flight;
  }

  /** `flight` has no more use for the park's wheel. */
  broughtFor(flight: SharedFlight): void {
    if (this.turningFor === flight) this.turningFor = null;
  }

  /** The car child `index` is in and sees, or null. */
  flightOf(index: number): SharedFlight | null {
    for (const flight of this.flights) if (flight.onScreen && flight.carries(index)) return flight;
    return null;
  }

  /** The ride whose own view `camera` is, or null. */
  flightThrough(camera: unknown): SharedFlight | null {
    for (const flight of this.flights) if (flight.onScreen && flight.eye === camera) return flight;
    return null;
  }

  /** The frame's own: once a frame, after every car's ride has moved. */
  settle(): void {
    const live = this.flights.some((flight) => flight.onScreen);
    if (!live && !this.live) return;
    this.live = live;
    const { real } = this;
    let space = 1;
    let park = false;
    let wheel = false;
    let elsewhere = false;
    for (const { index } of this.players.all) {
      const sky = this.flightOf(index)?.sky ?? ON_FOOT;
      space = Math.min(space, sky.space);
      park ||= sky.park;
      wheel ||= sky.wheel;
      elsewhere ||= sky.elsewhere;
    }
    real.setSpaceFactor(space);
    real.setParkVisible(park);
    real.setParkWheelVisible(wheel);
    real.setElsewhereVisible(elsewhere);
    this.frameWheel = wheel;
    this.showFrames();
  }

  private frameWheel = true;

  /** With one picture on the screen, player one's car is the one in it. */
  private showFrames(): void {
    for (const flight of this.flights) flight.group.visible = flight.onScreen && flight.carries(0);
  }

  /** Children whose own bodies are kept out of the picture being drawn: they sit in a car that is not in it. */
  private readonly away: Object3D[] = [];

  /** A child in a car that is not in `mine`'s picture is not in it either: she would sit in the sky with nothing round her. */
  private hideRidersApartFrom(mine: SharedFlight | null): void {
    for (const { index, player } of this.players.all) {
      const flight = this.flightOf(index);
      if (flight === null || flight === mine || !player.group.visible) continue;
      player.group.visible = false;
      this.away.push(player.group);
    }
  }

  private showRiders(): void {
    for (const body of this.away) body.visible = true;
    this.away.length = 0;
  }

  /** Picture `index` is about to be drawn: its own child's car and wheel. Answers what else is hers ({@link FlightSky}). */
  enter(index: number): Readonly<FlightSky> {
    this.showRiders();
    if (!this.live) return ON_FOOT;
    const mine = this.flightOf(index);
    this.hideRidersApartFrom(mine);
    for (const flight of this.flights) flight.group.visible = flight === mine;
    const sky = mine?.sky ?? ON_FOOT;
    this.real.setParkWheelVisible(sky.wheel);
    this.pictureAway = !sky.park;
    return sky;
  }

  /** After the last picture: the frame's own again. */
  leave(): void {
    this.showRiders();
    this.pictureAway = false;
    if (!this.live) return;
    this.real.setParkWheelVisible(this.frameWheel);
    this.showFrames();
  }
}
