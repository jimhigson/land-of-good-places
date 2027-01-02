import { BoxGeometry, Mesh, Object3D, Vector3 } from 'three';
import { ModelFade } from '../../art/style/modelFade';
import type { WarmVariant } from '../../boot/shaderWarmup';
import { STILL_BREATH } from '../../core/cameraBreath';
import { CAMERA_TINY_SHOT_ZOOM_MAX } from '../../core/constants';
import type { ExhibitCamera, ShotPlayer, ShotRules, WarmEntry } from './exhibitCamera';
import type { HiddenBaby } from './exhibits';

/**
 * **A found baby snake, right up close** (#1071) — Jim: *"on finding baby
 * snakes, make the camera zoom right into show them up close"*.
 *
 * The hall's own close-up camera (`exhibitCamera.ts`), with a fan of eyes an
 * arm's length round the baby instead of over her shoulder: each is raycast
 * against everything drawn in the hall, so the one it takes sees the baby
 * clear of leaves, pot and log. She and her pets dissolve while it is in, as
 * at the claw machine. The baby comes out of its hiding place, looks into the
 * camera, wiggles and flicks its tongue; then the camera goes home. About
 * three seconds, and any press skips it.
 *
 * She is held while it lasts: `Game.tick` swallows her presses
 * ({@link BabyCloseup.active}) and hands the first to {@link BabyCloseup.skip}.
 */

/**
 * A baby reared right up, metres: the top of its head over what it sits on,
 * and its coil's reach. Written here and not taken from `babySnake.ts`, whose
 * drawing would come into the boot chunk with them; `check:baby-closeup`
 * measures the drawn one against them.
 */
export const BABY_SNAKE_HEIGHT = 0.36;
export const BABY_SNAKE_RADIUS = 0.142;

const IN = 0.85;
const HOLD = 1.5;
const OUT = 0.75;
export const BABY_CLOSEUP_SECONDS = IN + HOLD + OUT;
/** A second tap of the press that found it is not a wish to skip it. */
const GRACE = 0.35;
/** The "N of 5 babies found!" stands on this spot over the snake's head, metres. */
const WORDS_OVER = 0.06;
/** How far in from the screen's edges the snake and its words are held, as a share of the half-frame. */
const MARGIN = 0.2;

/**
 * What the solver looks at: boxes stood where the baby will be once it is out,
 * not the baby where it hides as the press lands. Drawn nowhere.
 */
const FACE = new BoxGeometry(0.16, 0.14, 0.16);
const NECK = new BoxGeometry(0.1, 0.1, 0.1);

export class BabyCloseup {
  private readonly camera: ExhibitCamera;
  private showing: HiddenBaby | null = null;
  private running = false;
  private seconds = 0;
  private her: ShotPlayer | null = null;
  private companions: Object3D | null = null;
  private fades: ModelFade[] | null = null;
  private fading = false;
  private priming = false;
  private readonly eye = new Vector3();

  constructor(camera: ExhibitCamera) {
    this.camera = camera;
  }

  /** The close-up has the camera, and her: from the press until the camera is home. */
  get active(): boolean {
    return this.running;
  }

  /** The baby in it, while it is {@link active}. */
  get baby(): HiddenBaby | null {
    return this.showing;
  }

  attach(her: ShotPlayer | null, companions: Object3D | null): void {
    this.dropFades();
    this.her = her;
    this.companions = companions;
  }

  /** What the shot of `baby` looks at and asks for. */
  private shotOf(baby: HiddenBaby, parent: Object3D): { readonly sights: readonly Object3D[]; readonly rules: ShotRules } {
    parent.updateWorldMatrix(true, false);
    const spot = (x: number, y: number, z: number): Vector3 => parent.localToWorld(new Vector3(baby.show.x + x, baby.show.y + y, baby.show.z + z));
    const face = new Mesh(FACE);
    const neck = new Mesh(NECK);
    face.position.copy(spot(0, BABY_SNAKE_HEIGHT - 0.07, 0));
    neck.position.copy(spot(0, 0.17, 0));
    for (const each of [face, neck]) each.updateMatrixWorld();
    const drawn: Vector3[] = [];
    for (const y of [0, BABY_SNAKE_HEIGHT]) for (const x of [-1, 1]) for (const z of [-1, 1]) drawn.push(spot(x * BABY_SNAKE_RADIUS, y, z * BABY_SNAKE_RADIUS));
    const rules: ShotRules = {
      near: { backs: [0.9, 1.15, 0.7, 1.4], heights: [0.3, 0.45, 0.65, 0.9, 0.12] },
      ideal: { swing: 0, back: 0.9, height: 0.35 },
      contain: { points: [spot(0, BABY_SNAKE_HEIGHT + WORDS_OVER, 0)], drawn, margin: MARGIN },
      fill: true,
      zoomMax: CAMERA_TINY_SHOT_ZOOM_MAX,
      breath: STILL_BREATH,
      herHidden: true,
      holdsHer: true,
      timing: { in: IN, hold: HOLD, out: OUT },
    };
    return { sights: [face, neck], rules };
  }

  /** `baby` was just found. False if there is nobody to show it to, or she is on the tortoise. */
  start(baby: HiddenBaby): boolean {
    const her = this.her;
    const parent = baby.snake.root.parent;
    if (!her || !parent) return false;
    const { sights, rules } = this.shotOf(baby, parent);
    if (!this.camera.start(`baby:${baby.index}`, sights, [baby.snake.root], her, rules)) return false;
    this.showing = baby;
    this.running = true;
    this.seconds = 0;
    baby.snake.greet();
    return true;
  }

  /** Something was pressed: home now. */
  skip(): void {
    if (this.running && this.seconds >= GRACE) this.camera.cancel();
  }

  /** She has left the hall: everything put back at once. */
  end(): void {
    this.running = false;
    this.showing?.snake.lookAt(null);
    this.showing = null;
    if (this.fading) for (const fade of this.herFades()) fade.set(1);
    this.fading = false;
  }

  /** One frame, after the exhibit camera's own. */
  update(dt: number): void {
    if (this.priming) this.settlePrimes();
    if (this.running) {
      this.seconds += dt;
      const shot = this.camera.shot;
      if (shot && !this.camera.solving) this.showing?.snake.lookAt(this.eye.copy(shot.eye));
      if (!this.camera.active) {
        this.running = false;
        this.showing?.snake.lookAt(null);
        this.showing = null;
      }
    }
    const shown = this.running ? this.camera.herShown : 1;
    if (shown >= 1 && !this.fading) return;
    for (const fade of this.herFades()) fade.set(shown);
    this.fading = shown < 1;
  }

  /**
   * The shots of `babies`, to be solved behind her while she looks about
   * (`ExhibitCamera.warm`), so a press has only to check one: behind the
   * banana leaves it is the hundred-and-fortieth eye that sees. Not the one on
   * the tortoise, which will be somewhere else.
   */
  warmEntries(babies: readonly HiddenBaby[]): WarmEntry[] {
    const her = this.her;
    if (!her) return [];
    return babies.flatMap((baby) => {
      const parent = baby.snake.root.parent;
      if (!parent) return [];
      const { sights, rules } = this.shotOf(baby, parent);
      return [{ id: `baby:${baby.index}`, subjects: () => sights, cast: () => [baby.snake.root], at: baby.stand, facing: her.facing, rules }];
    });
  }

  /** Over the way into the hall: her dissolve drawn once under the cover, so the first one links nothing. */
  warm(): void {
    for (const fade of this.herFades()) fade.prime();
    this.priming = true;
  }

  /** Her dissolve, for `game/render/warmPasses.ts` (the claw machine's `herFadeVariant`, under this hall's lights). */
  herFadeVariant(): WarmVariant | null {
    const fades = this.herFades();
    if (fades.length === 0) return null;
    return {
      name: 'baby-closeup-her-fade',
      roots: this.fadeRoots(),
      during: (fn) => fades.reduceRight<() => void>((next, fade) => () => fade.during(next), fn)(),
    };
  }

  private fadeRoots(): Object3D[] {
    return [...(this.her ? [this.her.group] : []), ...(this.companions ? [this.companions] : [])];
  }

  private herFades(): ModelFade[] {
    if (!this.her) return [];
    this.fades ??= this.fadeRoots().map((root) => new ModelFade(root));
    return this.fades;
  }

  private settlePrimes(): void {
    let left = false;
    for (const fade of this.fades ?? []) if (!fade.settlePrime()) left = true;
    this.priming = left;
  }

  private dropFades(): void {
    for (const fade of this.fades ?? []) fade.dispose();
    this.fades = null;
    this.fading = false;
    this.priming = false;
  }
}

/** Where the words over a found baby stand, in the hall's own frame. */
export function wordsOver(baby: HiddenBaby, hall: Object3D): Vector3 {
  const parent = baby.snake.root.parent;
  const spot = new Vector3(baby.show.x, baby.show.y + BABY_SNAKE_HEIGHT + WORDS_OVER, baby.show.z);
  if (!parent) return spot;
  parent.updateWorldMatrix(true, false);
  return hall.worldToLocal(parent.localToWorld(spot));
}
