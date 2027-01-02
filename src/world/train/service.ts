/**
 * The bit of the train the rest of the game is allowed to see.
 *
 * The children in the park ride the train, and a `WanderDriver` deciding to
 * catch one needs to know four things: where the stations are, whether there is
 * a seat going, whether it still has one, and where the train has got to. It
 * does **not** need a reference to the train, the route, or three.js — so this
 * is the whole of the coupling between `entities/npc` and `world/train`, and it
 * is a plain data interface behind a module singleton.
 *
 * Why a singleton rather than something passed in: `NpcSystem` builds its
 * drivers in its constructor, and the train is built alongside it in `World`.
 * Threading a train through the crowd's constructor would put a park feature in
 * the signature of the character system, which is exactly the sort of coupling
 * `driver.ts` exists to avoid. A driver asks "is there a train today?" and gets
 * `null` in any world that does not have one.
 */

/** One platform of a station, and where a child stands on it to wait for the train. */
export interface TrainStop {
  /** Its place in {@link TrainService.stops}. */
  readonly index: number;
  /** Which station it is at ({@link TrainService.stoppedAt}): two platforms share one. */
  readonly station: number;
  readonly name: string;
  /** Centre of the platform. */
  readonly x: number;
  readonly z: number;
  /**
   * **Where a child waits for the train**: on the platform, back from its edge
   * — never where a carriage will pass, since the train stops for anybody in
   * its way (`ParkTrain.wayAhead`), and a child waiting in its way would hold
   * the very train she is waiting for. The first of {@link waits}.
   */
  readonly waitX: number;
  readonly waitZ: number;
  /**
   * **Every place to wait on this platform**, a child's width apart, the one
   * furthest from where the player's chip stands her first. A child takes one
   * for the whole wait ({@link TrainService.claimWait}) and nobody else is sent
   * to it: two children sent to one spot pushed each other, and the first
   * there — a metre across the platform in a second, and off its edge onto the
   * track within a minute — held the train she was waiting for.
   */
  readonly waits: readonly { readonly x: number; readonly z: number }[];
}

/**
 * Something holding a seat on the train.
 *
 * `WanderDriver` satisfies this structurally, so the train can pick its
 * passengers out of the crowd without importing the behaviour script — or the
 * crowd importing the train.
 */
export interface TrainPassenger {
  /** Seat number, or `null` when this one is not aboard. */
  readonly trainSeat: number | null;
}

export interface TrainService {
  readonly stops: readonly TrainStop[];

  /** The nearest platform to a point, or `null` if there are none. */
  nearestStop(x: number, z: number): TrainStop | null;

  /**
   * Takes a seat, if the train is standing at `stop` with room for one more.
   * Returns the seat number, or `null` if it is not offering.
   */
  claimSeat(stop: number): number | null;

  /** Still yours? Goes false if the train is rebuilt underneath you. */
  seatValid(seat: number): boolean;

  /** The station ({@link TrainStop.station}) the train carrying `seat` is standing at right now, or `null` while it moves. */
  stoppedAt(seat: number): number | null;

  /** Gives the seat up. Safe to call twice. */
  leaveSeat(seat: number): void;

  /**
   * Takes a place to wait at `stop` ({@link TrainStop.waits}), for the walk
   * there and the wait: its index, or `null` when every one is taken — then
   * there is no trip, and the child wonders again later.
   */
  claimWait(stop: number): number | null;

  /** Gives a place to wait back. Safe to call twice. */
  releaseWait(stop: number, wait: number): void;

  /** Is a body standing here on the line? — the train's own answer (`ParkTrain.onTheLine`). */
  onTheLine(x: number, y: number, z: number, radius: number): boolean;

  /** Is a body down on the track itself — on the line and not on a platform? (`ParkTrain.downOnTheLine`) */
  downOnTheLine(x: number, y: number, z: number, radius: number): boolean;

  /**
   * **The nearest place off the line** for a child of the crowd stood on it
   * — pushed off a platform's edge, say, by a player running about on it —
   * where she is clear of everything and of the line: beside it, out past its
   * fence, or else on the nearest platform. The train waits for anybody on
   * the line ahead of it, so a child who could not get off it would hold it
   * there for ever.
   */
  wayOff(x: number, z: number, radius: number): { readonly x: number; readonly z: number };
}

let current: TrainService | null = null;

/** Installed by `ParkTrain` when it is built, and cleared when it is disposed. */
export function setTrainService(service: TrainService | null): void {
  current = service;
}

/** The park's train, if this world has one. */
export function trainService(): TrainService | null {
  return current;
}
