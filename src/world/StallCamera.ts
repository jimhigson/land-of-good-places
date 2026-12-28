import { Vector3, type Object3D } from 'three';
import { CAMERA_DISTANCE, CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES } from '../core/constants';
import type { IsoCamera } from '../core/IsoCamera';
import { DEG, smoothstep } from '../core/mathUtils';
import { gather, type Surroundings } from './surroundings';
import { blendPose, turnBetween, type ShotPose } from './shotPose';
import { CHOOSING, GIVEN, HELLO, solveStallShot, type ShotFan, type ShotPart, type ShotScreen, type StallShot } from './stallShot';

/**
 * **The camera while she is at a stall** (`StallView.ts`): it goes to the
 * shopkeeper, draws out to everything there is to choose from, goes to what
 * she has just been given, and comes back. Where it stands each time is
 * `stallShot.ts`'s, for the screen it is on; this is when, and how it gets
 * from one to the next. Its own ease, placed and not chased, as a pet's
 * invitation is (`petInvite/scene.ts`).
 */

/** Which picture is wanted. */
export type StallLook = 'hello' | 'choose' | 'given';

/** What a stall says of itself, to be looked at. */
export interface StallLooks {
  /** What has to be seen. Asked again whenever {@link key} changes. */
  parts(look: StallLook): readonly ShotPart[];
  /** Another picture is wanted when this changes: her hat, what she has been given. */
  key(look: StallLook): string;
  /** Square on, degrees. */
  readonly yawDegrees: number;
  /** Everything about the stall that could be in the way, and the things in it that are {@link parts}. */
  readonly scenery: () => Object3D;
  readonly notScenery: readonly Object3D[];
  /** How far off something may be and still be in the way, metres: further, for a stall with a park round it. */
  readonly reach?: number;
  /** Under what there is to choose from, for its keycaps, CSS pixels: over what a chip takes. */
  readonly foot?: number;
}

const FANS = { hello: HELLO, choose: CHOOSING, given: GIVEN } as const;
/** Seconds to each. */
const WAY = { hello: 0.6, choose: 0.8, given: 0.65 } as const;
/** …and no faster round than this, degrees a second. */
const ROUND = 100;
/** …and when she could not wait to be let choose. */
const HURRIED = 0.4;
/** Milliseconds of looking for a picture in a frame: more while she waits for it. */
const LOOKING = 6;
const AHEAD = 2;
/** Nothing further from a stall than this is in the way, metres: the camera stands no further off. */
const SCENERY_REACH = 9.5;
/** What the ✕ takes of the corner, and a chip of the foot, before they have been measured, CSS pixels. */
const CORNER = 75;
const CHIP_FOOT = 70;
/** Two lines in a bubble over the shopkeeper's head, CSS pixels. */
const BUBBLE_HIGH = 96;
/** A big ride's own picture of the park, where it starts from. */
const RIG = { yawDegrees: CAMERA_YAW_DEGREES, pitchDegrees: CAMERA_PITCH_DEGREES, distance: CAMERA_DISTANCE } as const;

export class StallCamera {
  private readonly looks: StallLooks;
  private wanted: StallLook = 'choose';
  private hurried = false;
  /** Every picture found for this screen, by what it is of. */
  private readonly found = new Map<string, StallShot>();
  private screenKey = '';
  private finding: { readonly key: string; readonly steps: Generator<void, StallShot> } | null = null;
  private scenery: Surroundings | null = null;
  private from: ShotPose | null = null;
  private to: StallShot | null = null;
  private now: ShotPose | null = null;
  private foot = 0;
  private age = 0;
  private way = 1;
  private readonly focus = new Vector3();

  constructor(looks: StallLooks) {
    this.looks = looks;
  }

  /** From wherever the camera is. */
  begin(look: StallLook): void {
    this.wanted = look;
    this.from = this.to = this.now = null;
    this.hurried = false;
  }

  show(look: StallLook, hurried = false): void {
    this.wanted = look;
    this.hurried = hurried;
  }

  get look(): StallLook {
    return this.wanted;
  }

  /** The picture it is on, or on its way to. */
  get shot(): StallShot | null {
    return this.to;
  }

  /** It is there: the picture that was last asked for, and still. */
  get arrived(): boolean {
    return this.to !== null && this.age >= this.way && this.to === this.found.get(this.keyOf(this.wanted));
  }

  /** One frame, before the camera is updated. What it looks at, or null until the first picture is found. `foot`: what is said over the chip while she chooses takes this much more, CSS pixels. */
  drive(camera: IsoCamera, dt: number, corner: number, words: boolean, foot: number): Readonly<Vector3> | null {
    const { width, height } = camera.viewport;
    this.foot = foot;
    const screen: ShotScreen = {
      width,
      height,
      top: this.wanted === 'hello' ? BUBBLE_HIGH : words ? corner || CORNER : 0,
      foot: this.wanted === 'choose' ? CHIP_FOOT + (this.looks.foot ?? 0) + foot : 0,
      cornerWide: corner || CORNER,
      cornerHigh: corner || CORNER,
    };
    const screenKey = `${width}x${height} ${screen.cornerWide}`;
    if (screenKey !== this.screenKey) {
      this.screenKey = screenKey;
      this.found.clear();
      this.finding = null;
    }
    const shot = this.find(this.wanted, screen, this.to ? LOOKING / 2 : LOOKING);
    // While the shopkeeper talks, what comes next.
    if (shot && this.wanted === 'hello') this.find('choose', { ...screen, top: 0, foot: CHIP_FOOT + (this.looks.foot ?? 0) + foot }, AHEAD);

    if (shot && shot !== this.to) {
      this.from = this.now ?? { ...RIG, focus: camera.focusPoint.clone(), zoom: camera.zoom };
      this.from = { ...this.from, focus: this.from.focus.clone() };
      this.to = shot;
      this.age = 0;
      this.way = this.hurried ? HURRIED : Math.max(WAY[this.wanted], Math.abs(turnBetween(this.from.yawDegrees * DEG, shot.yawDegrees * DEG)) / DEG / ROUND);
    }
    if (!this.from || !this.to) return null;
    this.age += dt;
    this.now = blendPose(this.from, this.to, smoothstep(0, 1, Math.min(1, this.age / this.way)), this.focus);
    camera.snapShotOverride(this.now.yawDegrees, this.now.pitchDegrees, this.now.distance);
    camera.snapShotZoom(this.now.zoom);
    camera.snapTo(this.now.focus);
    return this.focus;
  }

  private keyOf(look: StallLook): string {
    return `${look} ${this.looks.key(look)}${look === 'choose' && this.foot > 0 ? ` over ${this.foot}` : ''}`;
  }

  /** The picture, if it has been found; else a little more of the search for it. */
  private find(look: StallLook, screen: ShotScreen, budget: number): StallShot | null {
    const key = this.keyOf(look);
    const have = this.found.get(key);
    if (have) return have;
    if (this.finding?.key !== key) this.finding = { key, steps: this.search(look, screen) };
    const until = performance.now() + budget;
    do {
      const step = this.finding.steps.next();
      if (!step.done) continue;
      this.finding = null;
      this.found.set(key, step.value);
      return step.value;
    } while (performance.now() < until);
    return null;
  }

  private *search(look: StallLook, screen: ShotScreen): Generator<void, StallShot> {
    const { looks } = this;
    const parts = looks.parts(look);
    if (!this.scenery) {
      const middle = new Vector3();
      const points = looks.parts('choose').flatMap(({ frame }) => frame);
      for (const point of points) middle.addScaledVector(point, 1 / points.length);
      this.scenery = yield* gather(looks.scenery(), middle, looks.notScenery, looks.reach ?? SCENERY_REACH);
    }
    const fan: ShotFan = { ...FANS[look], yaw: looks.yawDegrees };
    return yield* solveStallShot(screen, parts, this.scenery, fan);
  }
}
