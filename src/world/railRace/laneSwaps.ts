import { LANE_COUNT } from './dimensions';

/**
 * **Where the lanes change places round a lap** — the one owner of which slot
 * across the track a lane is in, and of how far it is lifted to get there.
 *
 * Jim, 26 December 2026: *"The railway lanes should also switch over at certain
 * places along the track so that the track on the inside could switch to be in
 * the middle or maybe later switch to be on the outside. Of course, they should
 * all resolve back to their original positions by the time they get back to the
 * start line"*.
 *
 * The lanes stand one cart apart, so two of them cannot trade places on the
 * level. A swap is a **leapfrog**: the innermost lane climbs, crosses over the
 * other three on a bridge and comes down on the outside, while those three dip
 * and each move in by one slot underneath it. {@link LANE_COUNT} swaps a lap
 * give every lane one turn over the top and one in every slot, and put all four
 * back where they started — so no lane is longer than another by more than the
 * bends make it.
 *
 * Everything is in metres from the arch, the same on both rings.
 */

/** The middle of each swap's crossing, from the arch. */
export const SWAP_CENTRES: readonly number[] = [146, 312, 478, 644];

/** How long the crossing itself is: all the sideways movement happens in it. */
export const SWAP_CROSS = 66;

/** How long a lane takes to climb to its crossing height, and to come back. */
export const SWAP_RAMP = 56;

/**
 * How much of the crossing the ramps lap over, as a share of its length. The
 * sideways move starts so gently that the lanes have not yet moved by the time
 * the climb is done.
 */
const RAMP_OVERLAP = 0.1;

/** The level the lower three run at under the bridge, from the ring's base. */
export const SWAP_LOW = -2.7;

/** ...and the level of the lane going over them. */
export const SWAP_HIGH = 6.8;

const RAMP_START = SWAP_CROSS * (0.5 - RAMP_OVERLAP) + SWAP_RAMP;

/** 0 to 1 with no speed and no bend at either end. */
const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));
const easeSlope = (t: number): number => (t <= 0 || t >= 1 ? 0 : 30 * t * t * (t - 1) * (t - 1));

/** Where one lane is at one place, and how fast that changes along the track. */
export interface LaneState {
  /** The slot across the track, 0 innermost; fractional while it is moving over. */
  slot: number;
  slotSlope: number;
  /** How much of the lane's height is the swap's {@link level} instead of its own humps, 0..1. */
  weight: number;
  weightSlope: number;
  /** {@link SWAP_LOW} or {@link SWAP_HIGH}. */
  level: number;
}

/** Which slot `lane` is in after `swaps` of them. */
const slotAfter = (lane: number, swaps: number): number => (lane - swaps + LANE_COUNT * 2) % LANE_COUNT;

/** The lane `lane` is, `fromArch` metres past the arch (0 to a lap). */
export function laneState(lane: number, fromArch: number, into: LaneState): LaneState {
  let index = 0;
  while (index < SWAP_CENTRES.length - 1 && fromArch > (SWAP_CENTRES[index]! + SWAP_CENTRES[index + 1]!) / 2) index += 1;
  const along = fromArch - SWAP_CENTRES[index]!;
  const before = slotAfter(lane, index);
  const move = (before === 0 ? LANE_COUNT : 0) - 1;
  const across = along / SWAP_CROSS + 0.5;
  into.slot = before + move * ease(across);
  into.slotSlope = (move * easeSlope(across)) / SWAP_CROSS;
  const up = (RAMP_START - Math.abs(along)) / SWAP_RAMP;
  into.weight = ease(up);
  into.weightSlope = (-Math.sign(along) * easeSlope(up)) / SWAP_RAMP;
  into.level = before === 0 ? SWAP_HIGH : SWAP_LOW;
  return into;
}

/** The lane going over the others here, which side of them it is on (-1 inside, 1 outside), and how far up it is, 0..1. */
export function leaperAt(fromArch: number): { readonly lane: number; readonly side: -1 | 1; readonly weight: number } {
  let lane = 0;
  while (lane < SWAP_CENTRES.length - 1 && fromArch > (SWAP_CENTRES[lane]! + SWAP_CENTRES[lane + 1]!) / 2) lane += 1;
  const along = fromArch - SWAP_CENTRES[lane]!;
  return { lane, side: along < 0 ? -1 : 1, weight: ease((RAMP_START - Math.abs(along)) / SWAP_RAMP) };
}
