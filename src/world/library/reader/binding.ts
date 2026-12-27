/**
 * **How an open book beds down on its binding.**
 *
 * An open book is a few heavy things joined together: two boards hinged to the
 * two edges of a spine as wide as the book is thick, and the paper, glued to the
 * spine, some of it lying on each board. Where the paper is decides how it all
 * sits. With nearly every page still on the right, the spine stands up against
 * the thick side, and the left board leans from the top of it down to the
 * table; in the middle the spine lies flat and both boards with it; at the end
 * it is the other way about.
 *
 * Nothing here is a table of poses. The spine is pulled by the paper, whose two
 * halves want to be level where they meet, and by the weight of whichever side
 * is held up off the table; each board falls back to the table when it is
 * thrown up off it. So one page over moves it by a hair, and a jump of ten
 * chapters rocks the whole book over.
 *
 * It is stepped at a fixed rate whatever the frames do, with the weights taken
 * to have moved evenly through each frame, so it goes the same way at 30 frames
 * a second and at 120. Pure arithmetic, no three.js.
 */

/** How one half of the open book sits. */
export interface SidePose {
  /** The edge its board is hinged on: how far out from the middle of the book, and how high off the table, metres. */
  readonly hingeX: number;
  readonly hingeZ: number;
  /** How steeply the board falls from there to its outer edge, radians; below zero, that edge is up. */
  readonly slope: number;
}

export interface BindingPose {
  readonly left: SidePose;
  readonly right: SidePose;
  /** The spine's lean, radians: over 0 its left edge is up, and it stands against the paper on the right. */
  readonly lean: number;
}

const STEP = 1 / 240;
/** A frame longer than this was no frame: the book is found at rest. */
const LONGEST = 0.25;

/** The spine's width for the paper's thickness, and how much of it shows between two boards lying flat. */
const SPINE = 0.85;
const SPREAD = 0.8;
/** How hard the paper pulls the spine, how far over it can, and how hard a raised side's weight pulls it back. */
const PULL = 200;
const REACH = 0.88;
const WEIGHT = 60;
/** What a board weighs, against all the paper. */
const BOARD = 0.15;
const SPINE_DRAG = 15;
/** How round the spine's back is: it rolls from one edge to the other and does not trip. */
const ROUND = 0.08;
/** A board thrown up off the table: how it falls back, and how much of a blow is left when it lands. */
const FALL = 170;
const BOARD_DRAG = 11;
const BOUNCE = 0.3;
/** How much of its hinge's jerk throws a board's outer edge up, and how much the paper leaving it does. */
const JERK = 1.1;
const SPRING_UP = 9;
/** Slower than this and lower than this, in spine's widths, it is at rest. */
const REST = 0.0015;

/** `x` where it is above nought, with the corner rounded. */
const above = (x: number): number => (x + Math.sqrt(x * x + ROUND * ROUND)) / 2;
const aboveSlope = (x: number): number => (1 + x / Math.sqrt(x * x + ROUND * ROUND)) / 2;

interface State {
  /** The sine of the spine's lean, and its speed. */
  u: number;
  du: number;
  /** How far up each board's outer edge is, in spine's widths, left then right, and its speed. */
  e: [number, number];
  de: [number, number];
}

const copy = (state: State): State => ({ u: state.u, du: state.du, e: [...state.e], de: [...state.de] });

export class Binding {
  /** The spine's width, metres. */
  readonly spine: number;
  private readonly boardW: number;
  private now: State = { u: 0, du: 0, e: [0, 0], de: [0, 0] };
  private before: State = copy(this.now);
  /** Time since the last step, and the weights at the last frame: each side's share of the paper. */
  private owing = 0;
  private load: [number, number] = [0, 1];
  private quiet = true;

  /** For `paper` metres of paper between boards `boardW` wide. */
  constructor(paper: number, boardW: number) {
    this.spine = paper * SPINE;
    this.boardW = boardW;
  }

  /** The farthest from the middle a board is ever hinged, metres. */
  get spread(): number {
    return (this.spine * SPREAD) / 2;
  }

  /** At rest: no step will change anything until the weights do. */
  get still(): boolean {
    return this.quiet;
  }

  /** Goes on `dt` seconds, in which the paper on each side has come to be `left` and `right` of the whole. */
  step(dt: number, left: number, right: number): void {
    const from = this.load;
    const moved = Math.abs(from[0] - left) + Math.abs(from[1] - right) > 1e-9;
    if (this.quiet && !moved) return;
    if (!(dt <= LONGEST)) {
      this.settle(left, right);
      return;
    }
    if (dt <= 0) return;
    const due = this.owing + dt;
    const steps = Math.floor(due / STEP + 1e-9);
    let last = this.at(-this.owing / dt, from, [left, right]);
    for (let i = 1; i <= steps; i += 1) {
      const load = this.at((i * STEP - this.owing) / dt, from, [left, right]);
      this.before = copy(this.now);
      this.advance(load, last);
      last = load;
    }
    this.owing = Math.max(0, due - steps * STEP);
    this.load = [left, right];
    this.quiet = false;
    const { u, du, e, de } = this.now;
    if (moved || Math.abs(this.force(u, left, right)) > REST * PULL || Math.abs(du) > REST * 4 || Math.max(...e) > REST || Math.max(...de.map(Math.abs)) > REST * 8) return;
    this.now = { u, du: 0, e: [0, 0], de: [0, 0] };
    this.before = copy(this.now);
    this.quiet = true;
  }

  /** Puts it at rest under these weights. */
  settle(left: number, right: number): void {
    this.load = [left, right];
    for (let i = 0; i < 4 / STEP; i += 1) this.advance(this.load, this.load);
    this.now = { u: this.now.u, du: 0, e: [0, 0], de: [0, 0] };
    this.before = copy(this.now);
    this.owing = 0;
    this.quiet = true;
  }

  /** It is held shut, the spine square to the boards: +1 lying on its back cover, −1 on its front. Let go, it falls open. */
  hold(way: 1 | -1): void {
    this.now = { u: way * 0.95, du: 0, e: [0, 0], de: [0, 0] };
    this.before = copy(this.now);
    this.quiet = false;
  }

  /** A board comes down on the table: its edge bounces, at `speed` spine's widths a second. */
  knock(side: 'left' | 'right', speed: number): void {
    this.now.de[side === 'left' ? 0 : 1] += speed;
    this.quiet = false;
  }

  /** How it sits at this moment, `open` of the way open: shut, a book is square. */
  pose(open = 1): BindingPose {
    const part = this.quiet ? 1 : Math.min(1, this.owing / STEP);
    const mix = (a: number, b: number): number => a + (b - a) * part;
    const u = mix(this.before.u, this.now.u);
    const { spine, boardW } = this;
    const hingeX = this.spread * Math.sqrt(Math.max(0, 1 - u * u)) * open;
    const side = (at: 0 | 1, up: number): SidePose => {
      const hingeZ = spine * above(up) * open;
      const edge = spine * mix(this.before.e[at], this.now.e[at]) * open;
      return { hingeX, hingeZ, slope: Math.asin((hingeZ - edge) / boardW) };
    };
    return { left: side(0, u), right: side(1, -u), lean: Math.asin(Math.max(-1, Math.min(1, u))) };
  }

  /** The weights `part` of the way through a frame. */
  private at(part: number, from: readonly [number, number], to: readonly [number, number]): [number, number] {
    const p = Math.min(1, Math.max(0, part));
    return [from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p];
  }

  /** What turns the spine, but for the drag. */
  private force(u: number, left: number, right: number): number {
    return PULL * (REACH * (right - left) - u) - WEIGHT * ((BOARD + left) * aboveSlope(u) - (BOARD + right) * aboveSlope(-u));
  }

  private advance(load: readonly [number, number], last: readonly [number, number]): void {
    const { now } = this;
    const wasUp = [aboveSlope(now.u) * now.du, -aboveSlope(-now.u) * now.du];
    now.du += (this.force(now.u, load[0], load[1]) - SPINE_DRAG * now.du) * STEP;
    now.u = Math.max(-0.97, Math.min(0.97, now.u + now.du * STEP));
    const isUp = [aboveSlope(now.u) * now.du, -aboveSlope(-now.u) * now.du];
    for (const side of [0, 1] as const) {
      const lost = Math.max(0, last[side] - load[side]);
      now.de[side] += -JERK * (isUp[side]! - wasUp[side]!) + SPRING_UP * lost - (FALL * now.e[side] + BOARD_DRAG * now.de[side]) * STEP;
      now.e[side] += now.de[side] * STEP;
      if (now.e[side] < 0) {
        now.e[side] = 0;
        now.de[side] = Math.abs(now.de[side]) * BOUNCE;
      }
    }
  }
}
