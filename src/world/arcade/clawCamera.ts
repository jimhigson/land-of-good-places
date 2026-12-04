import type { Object3D, Vector3 } from 'three';
import type { IsoCamera } from '../../core/IsoCamera';
import { STILL_BREATH } from '../../core/cameraBreath';
import type { CollisionWorld } from '../Collision';
import { ExhibitCamera, type ExhibitShot, type ShotInput, type ShotPlayer, type ShotRoom, type ShotRules, type SolveReport } from '../reptileHouse/exhibitCamera';
import { ARCADE_ROOM_WALL_HEIGHT } from './dimensions';
import { ARCADE_FLOOR_Y, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, ARCADE_ROOM_INNER_X, ARCADE_ROOM_INNER_Z } from './layout';

/**
 * **The claw machine's close-up (#825)** — Jim: *"a claw machine … where the
 * camera comes in and zooms in on the game"*.
 *
 * No new camera. This is the game's one composed close-up — the Reptile
 * House's exhibit camera (`reptileHouse/exhibitCamera.ts`), director and
 * solver both, which story time already borrows (`library/storyCamera.ts`) —
 * in the arcade's room: a fan of eyes behind her, each raycast against
 * everything drawn in the room (the glass is see-through to it), the frame
 * made to hold the whole glass case and the spot a won capsule opens in, on
 * whatever screen is there; the move down a smooth curve, and home the same
 * way. She dissolves as it comes in ({@link ClawCamera.herShown}), so the eye
 * stands square on to the glass where her head was and the game fills the
 * picture. This file decides only *when* and *of what*.
 *
 * - **In** the moment she presses Play, and it **holds** while she plays —
 *   however long she takes to aim, and through as many near misses as she
 *   has. The stick and the keys steer the claw, not her, so they never take
 *   the camera back ({@link PLAYING}).
 * - **Home** on the exhibit camera's own ease once the round she won has been
 *   revealed ({@link release}), and at once when she leaves (the ✕, Esc —
 *   {@link cancel}).
 *
 * Wired like story time's: `Arcade` steps it and hands back its claim, which
 * `Game.tick` folds into its one `focusClaim`.
 */

/** The arcade's room as the solver takes a room: its walls, its floor, its open top. */
export const ARCADE_SHOT_ROOM: ShotRoom = {
  originX: ARCADE_ORIGIN_X,
  originZ: ARCADE_ORIGIN_Z,
  innerX: ARCADE_ROOM_INNER_X,
  innerZ: ARCADE_ROOM_INNER_Z,
  floorY: ARCADE_FLOOR_Y,
  wallHeight: ARCADE_ROOM_WALL_HEIGHT,
};

/**
 * What the close-up asks of the solver, for the press and for the warm-up
 * alike: the same rules, so the warm-up's eye is the one a press would find.
 */
function clawRules(contain: readonly Vector3[]): ShotRules {
  return {
    overHerShoulder: true,
    ideal: CLAW_IDEAL,
    contain: { points: [], drawn: contain, margin: CLAW_FRAME_MARGIN },
    // Filled, not only held: the eye comes nearer until the camera's longest lens fills the frame with it.
    fill: true,
    // The aim held on the case it was solved for: the claw moves, the picture does not.
    breath: STILL_BREATH,
    herHidden: true,
    // Nothing in the room moves while it is solved — she is held at the controls — so it may
    // pause anywhere, and a slice a frame never makes a long one.
    stepwise: true,
  };
}

/** While she plays, the stick is the claw's: nothing she presses takes the camera back. */
const PLAYING: ShotInput = { manualMoveActive: false, justPressed: () => false };

/**
 * The shot we would draw by hand: **square on to the glass, from where she
 * stands**, just over the case's roof line — the whole game filling the
 * picture, as if she were leaning in to look. She is hidden for it
 * (`ShotRules.herHidden`): she plays at arm's length and is as tall as the
 * machine, so from every eye over her shoulder that could see into the case,
 * her hat and hair covered half the glass (measured: 52%, desktop and phone).
 * 1.6 m back holds the case's width on an upright phone; a landscape screen,
 * whose frame the case would not fill from there (`ShotRules.fill`), takes the
 * eye nearer, down to where she stood.
 */
const CLAW_IDEAL = { swing: 0, back: 1.6, height: 2.3 } as const;

/** How far in from the screen's edges the case is held, as a share of the half-frame. */
export const CLAW_FRAME_MARGIN = 0.12;

/** The shot's id, for the director's memory of eyes that worked. */
export const CLAW_SHOT_ID = 'claw-machine';

export interface ClawCameraWorld {
  /** The room's root: everything drawn in it may block a sightline. */
  readonly hall: Object3D;
  readonly collision: CollisionWorld;
  readonly camera: IsoCamera;
  /** The case's panes: see-through to the solver. */
  readonly seeThrough: readonly Object3D[];
}

export class ClawCamera {
  private readonly director: ExhibitCamera;
  /** The game is on: the shot holds. */
  private holding = false;

  constructor(world: ClawCameraWorld) {
    this.director = new ExhibitCamera({ ...world, room: ARCADE_SHOT_ROOM });
  }

  /** The camera is the shot's this frame, from Play until it is home. */
  get active(): boolean {
    return this.director.active;
  }

  /** `'idle'`, `'in'`, `'hold'` or `'out'` — for the checks. */
  get state(): ExhibitCamera['state'] {
    return this.director.state;
  }

  /** The shot as solved, the last time one was — for the checks. */
  get shot(): ExhibitShot | null {
    return this.director.shot;
  }

  /**
   * **How much of her is drawn this frame**, 1 to 0: she dissolves over the
   * middle of the way in, is gone while it holds, and comes back over the
   * middle of the way home (`ExhibitCamera.herShown`).
   */
  get herShown(): number {
    return this.director.herShown;
  }

  /** Why the last solve turned its candidate eyes down — for the checks. */
  get report(): SolveReport | null {
    return this.director.report;
  }

  /** How many times no clear shot could be found (the camera then stays where it is) — for the checks. */
  get unsolved(): number {
    return this.director.unsolved.length;
  }

  /**
   * **Play was pressed**: solve the shot of `subjects` (the case's panes, whose
   * box is the case) from where she stands, holding `contain` in frame too,
   * with `cast` — the claw and the capsules, which move while she plays —
   * hiding nothing.
   */
  start(subjects: readonly Object3D[], cast: readonly Object3D[], her: ShotPlayer, contain: readonly Vector3[]): boolean {
    this.holding = true;
    return this.director.start(CLAW_SHOT_ID, subjects, cast, her, clawRules(contain));
  }

  /**
   * **On entering the room: get the shot ready before she asks for it** — the
   * room's big meshes cut into pieces for the solver's rays
   * (`ExhibitCamera.prepare`), then the shot solved from her spot at the
   * controls (`ExhibitCamera.warm`), both a slice a frame while nothing else
   * wants the camera. The press then re-checks an eye that worked. Measured
   * before, on the shipped build: the first press of a visit was one frame of
   * 161 ms on an M4 Pro and 612 ms under the phone stand-in's 4x CPU
   * throttle, the solve reading the machine's 25,000 baked triangles ray by
   * ray. The answer is the one a press solves; only when it is worked out moves.
   */
  warm(stand: Vector3, facing: number, subjects: readonly Object3D[], cast: readonly Object3D[], contain: readonly Vector3[]): void {
    this.director.prepare();
    this.director.warm([{ id: CLAW_SHOT_ID, at: stand, facing, subjects: () => subjects, cast: () => cast, rules: clawRules(contain) }]);
  }

  /** The room is still being got ready ({@link warm}) — for the checks. */
  get warming(): boolean {
    return this.director.preparing || this.director.warmingLeft > 0;
  }

  /** **The round is over**: the shot eases home on its own once it has held its least. */
  release(): void {
    this.holding = false;
  }

  /** **She left**: home at once, on the short ease. */
  cancel(): void {
    this.holding = false;
    this.director.cancel();
  }

  /** One frame: steps the director and writes the camera through it, returning the focus it claims, or `null`. */
  apply(camera: IsoCamera, dt: number, her: ShotPlayer, inside: boolean): Readonly<Vector3> | null {
    // Out in the park with no shot under way, there is nothing to step — and
    // the room's getting ready ({@link warm}) waits for her to come back in
    // rather than spend the park's frames.
    if (inside || this.director.active) this.director.update(dt, PLAYING, her, inside, this.holding ? Infinity : 0);
    return this.director.apply(camera);
  }
}
