import { Color, MathUtils, Matrix4, PerspectiveCamera, Quaternion, SRGBColorSpace, Vector3, type Object3D } from 'three';
import { smoothstep } from '../core/mathUtils';
import { RideGlide } from '../core/rideGlide';
import type { InputSystem } from '../core/input/InputSystem';
import type { ParadeMember } from '../entities/parade/ParadeMember';
import type { Player } from '../entities/Player';
import type { Physics } from '../physics/Physics';
import { playShutter } from '../ui/chime';
import { PhotoPrint } from './PhotoPrint';
import { selfieFileName } from './savePhoto';

/**
 * **A selfie** (#1072) — Jim: *"the player get a picture of their face, with
 * the park or whatever is behind them showing, smiling, with their pets jumping
 * into the frame too. It shows the photo and gives the option to save or
 * skip."*
 *
 * The park holds still ({@link Selfie.holdsPark}). The camera comes round in
 * front of her face, she smiles, her pets jump up into the picture
 * round her, one soft flash, and the photo is shown to keep or
 * not. Then everything is where it was.
 *
 * **Nothing she owns is moved.** She and her pets are posed only for the
 * drawing: {@link Selfie.unpose} puts every one back before the park next
 * asks where they are, and {@link Selfie.pose} sets them again after it has.
 *
 * The picture is taken by the game's own drawing of the park, at the photo's
 * own size, behind the flash.
 */

/** The photo, pixels: four by three whatever the screen, so it always has room for everybody. */
export const PHOTO_WIDTH = 2048;
export const PHOTO_HEIGHT = 1536;
const PHOTO_ASPECT = PHOTO_WIDTH / PHOTO_HEIGHT;

const COME_ROUND = 0.95;
const FIRST_PET = 0.7;
const BETWEEN_PETS = 0.09;
const JUMP = 0.5;
/** After the last pet is up, before the flash. */
const POSE = 0.35;
const FLASH_IN = 0.12;
const FLASH_OUT = 0.55;
const GO_HOME = 0.75;
const PETS_DOWN = 0.3;

/** Half the picture's height at her face, metres. */
const HALF_FRAME = 1.22;
/** From her face to the lens, as far as there is room for. */
const REACHES = [2.1, 1.6, 1.15] as const;
/** The middle of her face over the middle of her head's own joint, metres. */
const FACE_UP = 0.36;
/** Her pets are drawn this share of the way from the lens to her, so nothing beside her is in front of them. */
const PETS_AT = 0.72;
/** Everything this far in front of her is drawn, metres, however far off the lens is. */
const NEAR_HER = 2.4;
/** Clear air the lens and the pets need. */
const CLEAR = 0.3;

/**
 * Where each pet jumps up to: across and up the picture, −1 to 1, and how big
 * it may be, as a share of the picture's half-height. Her face and hair have
 * the middle; the first few are the biggest.
 */
type Place = readonly [x: number, y: number, size: number];
const FEW: readonly Place[] = [
  [0.7, -0.42, 0.9],
  [-0.7, -0.42, 0.9],
  [0.72, 0.5, 0.72],
  [-0.72, 0.5, 0.72],
];
const MANY: readonly Place[] = [
  [0.7, -0.08, 0.6],
  [-0.7, -0.08, 0.6],
  [0.74, 0.6, 0.55],
  [-0.74, 0.6, 0.55],
  [0.83, -0.7, 0.52],
  [-0.83, -0.7, 0.52],
  [0.5, -0.8, 0.4],
  [-0.5, -0.8, 0.4],
];

/** Behind her by this much, metres, another child is part of the park again. */
const FAR_ENOUGH = 3.5;

/**
 * How much another child spoils the picture taken from `reach` along `way`:
 * between her and the lens, a great deal; right behind her, where that big face
 * would fill the space beside hers, less the further off; out of it, nothing.
 * `from` is from her face to that child.
 */
export function inTheWay(from: Readonly<Vector3>, way: Readonly<Vector3>, side: Readonly<Vector3>, reach: number): number {
  const behind = -from.dot(way);
  const depth = reach + behind;
  if (depth < 0.2 || behind > FAR_ENOUGH) return 0;
  // Half the picture there, and half a child.
  if (Math.abs(from.dot(side)) > (HALF_FRAME * PHOTO_ASPECT * depth) / reach + 0.6) return 0;
  return behind < 0 ? 5 : 3 * (1 - behind / FAR_ENOUGH);
}

/** Pet `index` of `count`'s place. */
export function petPlace(index: number, count: number): Place {
  return (count <= FEW.length ? FEW : MANY)[index]!;
}

export interface SelfieHost {
  readonly player: Player;
  /** The companions out with her, whether or not there is room for all of them round her now. */
  companions(): readonly ParadeMember[];
  /** Where the other children stand, their feet. */
  others(): readonly Readonly<Vector3>[];
  readonly physics: Physics;
  readonly input: InputSystem;
  readonly ui: HTMLElement;
  /** The camera the park is drawn through when nobody else has it. */
  home(): PerspectiveCamera;
  /** The screen's own shape. */
  aspect(): number;
  /** The park drawn through `camera` at this size, once, as a picture of its own, `exposure` times as bright. */
  picture(camera: PerspectiveCamera, width: number, height: number, exposure: number): HTMLCanvasElement;
  /** Her skin's own colour. */
  skin(): number;
  /** Everything is as it was. */
  finished(): void;
}

interface Kept {
  readonly object: Object3D;
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  readonly scale: Vector3;
  readonly visible: boolean;
}

type Phase = 'pose' | 'flash' | 'print' | 'home';

export class Selfie {
  /** What the park is drawn through while it lasts. */
  readonly camera: PerspectiveCamera;
  private readonly host: SelfieHost;
  private readonly glide = new RideGlide();
  /** The lens in her hand. */
  private readonly lens = new PerspectiveCamera(50, 1, 0.1, 6000);
  private readonly pets: readonly ParadeMember[];
  private readonly kept: Kept[] = [];
  private readonly flash: HTMLElement;
  private print: PhotoPrint | null = null;
  private phase: Phase = 'pose';
  private t = 0;
  /** Seconds since the start, for the bobbing. */
  private clock = 0;
  private readonly face = new Vector3();
  private readonly up = new Vector3();
  /** Turned this far from the way she was facing, for a better view behind her. */
  private turn = 0;
  private reach: number = REACHES[0];
  private ended = false;

  constructor(host: SelfieHost) {
    this.host = host;
    this.camera = this.glide.camera;
    this.pets = host.companions().slice(0, MANY.length);
    this.frameUp();
    this.glide.start(host.home(), host.player.position);
    host.player.model.setExpression('happy');
    this.flash = document.createElement('div');
    this.flash.className = 'selfie-flash';
    host.ui.append(this.flash);
    this.advanceCamera();
  }

  /** The park stands still for it. */
  get holdsPark(): boolean {
    return !this.ended;
  }

  /** Where it has got to, for the checks. */
  get state(): Phase | 'over' {
    return this.ended ? 'over' : this.phase;
  }

  /** Each pet's place in the picture as posed, for the checks. */
  get posed(): readonly { readonly uid: string; readonly root: Object3D }[] {
    return this.pets.map((pet) => ({ uid: pet.uid, root: pet.root }));
  }

  get photoLens(): PerspectiveCamera {
    return this.lens;
  }

  /** The keys and the pad: nothing until there is a photo to choose about, but Escape and B, which call it off. */
  control(): void {
    if (this.print) this.print.control(this.host.input);
    else if (this.phase === 'pose' && (this.host.input.justPressed('menu') || this.host.input.justPressed('cancel'))) this.goHome();
  }

  /** The use button: presses the lit one of Save and Skip. */
  pressChosen(): void {
    this.print?.pressChosen();
  }

  /** One frame, wall-clock seconds: the park's own clock is stopped. After the park's frame, before it is drawn. */
  update(dt: number): void {
    if (this.ended) return;
    this.t += dt;
    this.clock += dt;
    if (this.phase === 'pose' && this.t >= this.poseSeconds()) this.enter('flash');
    if (this.phase === 'flash') {
      const up = this.t / FLASH_IN;
      this.flash.style.opacity = String(up < 1 ? up : Math.max(0, 1 - (this.t - FLASH_IN) / FLASH_OUT));
      if (up >= 1 && !this.taken) {
        this.taken = true;
        this.pose();
        this.take();
      }
    }
    if (this.phase === 'home' && this.t >= GO_HOME) {
      this.end();
      return;
    }
    this.pose();
    this.advanceCamera();
  }

  private taken = false;

  /** Before the park's next frame: everybody back where the park has them. */
  unpose(): void {
    for (const { object, position, quaternion, scale, visible } of this.kept) {
      object.position.copy(position);
      object.quaternion.copy(quaternion);
      object.scale.copy(scale);
      object.visible = visible;
    }
    this.kept.length = 0;
  }

  /** At once, wherever it had got to. */
  end(): void {
    if (this.ended) return;
    this.unpose();
    this.ended = true;
    this.print?.dispose();
    this.print = null;
    this.flash.remove();
    this.host.player.model.setExpression('neutral');
    this.host.finished();
  }

  // -------------------------------------------------------------- internals

  private enter(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
  }

  private poseSeconds(): number {
    return Math.max(COME_ROUND, FIRST_PET + this.pets.length * BETWEEN_PETS + JUMP) + POSE;
  }

  /**
   * Where the lens goes: in front of her face, as she is facing unless there
   * is something in the way there or right behind her — then she turns, no
   * further than she needs, to where it is open.
   */
  private frameUp(): void {
    const { player, physics } = this.host;
    player.group.updateWorldMatrix(true, true);
    this.up.set(0, 1, 0).applyQuaternion(player.group.quaternion); // flat-ok: her own frame's up, turned into the world
    player.model.head.getWorldPosition(this.face).addScaledVector(this.up, FACE_UP);
    const ahead = new Vector3(0, 0, 1).applyQuaternion(player.group.quaternion);
    const way = new Vector3();
    const side = new Vector3();
    const clear = (from: Vector3, to: Vector3, radius = CLEAR): boolean => physics.sweepClear(radius, from.x, from.y, from.z, to.x, to.y, to.z, { people: false });
    const from = new Vector3();
    const to = new Vector3();
    let best = -Infinity;
    const others = this.host.others();
    for (const reach of REACHES) {
      for (let step = 0; step < 18; step += 1) {
        const turn = (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * 20;
        way.copy(ahead).applyAxisAngle(this.up, MathUtils.degToRad(turn));
        side.crossVectors(this.up, way);
        // From just off her face out to the lens: nothing may be in that.
        if (!clear(from.copy(this.face).addScaledVector(way, 0.5), to.copy(this.face).addScaledVector(way, reach))) continue;
        // Room at each side for the pets, and a view behind her.
        let score = -Math.abs(turn) / 60;
        for (const at of others) score -= inTheWay(to.copy(at).sub(this.face), way, side, reach);
        for (const x of [-1, 1]) {
          for (const down of [0, 0.75]) {
            if (clear(from.copy(this.face).addScaledVector(way, reach), to.copy(this.face).addScaledVector(way, reach * (1 - PETS_AT)).addScaledVector(side, x * 0.8).addScaledVector(this.up, -down))) score += 1;
          }
          for (const far of [1.6, 4, 9]) {
            if (clear(from.copy(this.face).addScaledVector(side, x * 0.7), to.copy(this.face).addScaledVector(side, x * (0.7 + far * 0.4)).addScaledVector(way, -far), 0.1)) score += 0.7;
          }
        }
        if (score <= best) continue;
        best = score;
        this.turn = turn;
        this.reach = reach;
      }
      if (best > -Infinity) break;
    }
    // Walled in on every side: as she stands, as near as it goes.
    if (best === -Infinity) this.reach = REACHES[REACHES.length - 1]!;

    way.copy(ahead).applyAxisAngle(this.up, MathUtils.degToRad(this.turn));
    this.lens.position.copy(this.face).addScaledVector(way, this.reach).addScaledVector(this.up, 0.06);
    this.lens.up.copy(this.up);
    this.lens.lookAt(this.face);
    this.lens.near = 0.12;
    this.shapeLens(this.host.aspect());
    this.lens.updateMatrixWorld();
  }

  /** The lens for a picture of this shape, always holding all of the photo's. */
  private shapeLens(aspect: number): void {
    this.lens.aspect = aspect;
    this.lens.fov = MathUtils.radToDeg(2 * Math.atan((HALF_FRAME * Math.max(1, PHOTO_ASPECT / aspect)) / this.reach));
    this.lens.updateProjectionMatrix();
  }

  private advanceCamera(): void {
    const { player } = this.host;
    if (this.phase === 'home') this.glide.blend(this.host.home(), player.position, smoothstep(0, 1, this.t / GO_HOME));
    else {
      this.shapeLens(this.host.aspect());
      this.glide.blend(this.lens, player.position, this.phase === 'pose' ? smoothstep(0, 1, this.t / COME_ROUND) : 1);
    }
    // On its way between the two it may pass through a stall or a tree: nothing
    // much nearer the lens than she is gets drawn, but the ground in the picture.
    const away = this.camera.position.distanceTo(this.face);
    const tall = 2 * away * Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    this.camera.near = Math.max(this.lens.near, away - Math.max(NEAR_HER, tall * 1.3));
    this.camera.updateProjectionMatrix();
  }

  private keep(object: Object3D): void {
    this.kept.push({ object, position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone(), visible: object.visible });
  }

  /** Everybody set for the drawing: her turned to the lens, her pets up in the air. */
  private pose(): void {
    this.unpose();
    const { group, model } = this.host.player;
    const home = this.phase === 'home';
    const inHand = home ? 1 - smoothstep(0, 1, this.t / GO_HOME) : this.phase === 'pose' ? smoothstep(0, 1, this.t / COME_ROUND) : 1;
    this.keep(group);
    this.keep(model.head);
    group.quaternion.premultiply(TURN.setFromAxisAngle(this.up, MathUtils.degToRad(this.turn) * inHand));
    model.head.rotation.z += 0.08 * inHand;

    const reach = this.reach * PETS_AT;
    const half = HALF_FRAME * PETS_AT;
    this.pets.forEach((pet, index) => {
      const [x, y, size] = petPlace(index, this.pets.length);
      const since = this.t - FIRST_PET - index * BETWEEN_PETS;
      const up = home ? 1 - this.t / PETS_DOWN : this.phase === 'pose' ? since / JUMP : 1;
      if (home && up <= 0) return;
      this.keep(pet.root);
      if (up <= 0) {
        // Still where it stands, unless it had no room to stand.
        return;
      }
      const risen = jumpUp(Math.min(1, up));
      // Its ears and tail reach past the body it stands on.
      const wide = Math.max(pet.height, pet.bodyRadius * 2.6);
      // As big as its place has room for: no pet so small it is missed.
      const scale = Math.min(1.5, (size * half) / wide);
      const bob = Math.sin(this.clock * 5 + index * 1.7) * 0.02;
      const across = x * half * PHOTO_ASPECT;
      const over = MathUtils.lerp(-0.75 - Math.max(1, PHOTO_ASPECT / this.host.aspect()), y, risen) * half + bob - (pet.height * scale) / 2;
      AT.set(across, over, -reach).applyMatrix4(this.lens.matrixWorld);
      // Facing the lens, leaning out from her a little, as something mid-jump does.
      LOOK.lookAt(this.lens.position, AT, this.up);
      pet.root.quaternion.setFromRotationMatrix(LOOK).multiply(TURN.setFromAxisAngle(FORWARD, -x * 0.22 + Math.sin(this.clock * 4 + index) * 0.05));
      pet.root.position.copy(AT);
      pet.root.scale.setScalar(scale);
      pet.root.visible = true;
    });
  }

  /** The photo, drawn now, behind the flash. */
  private take(): void {
    playShutter();
    this.shapeLens(PHOTO_ASPECT);
    // The flash lights her: a small picture first, to see how dark it is here.
    const lift = flashLift(faceLight(this.host.picture(this.lens, SMALL, (SMALL * 3) / 4, 1)), luminance(TINT.setHex(this.host.skin())));
    const canvas = this.host.picture(this.lens, PHOTO_WIDTH, PHOTO_HEIGHT, lift);
    canvas.toBlob(
      (blob) => {
        if (this.ended) return;
        if (!blob) {
          console.error('Land of Good Places: the selfie could not be made into a picture.');
          this.goHome();
          return;
        }
        const file = new File([blob], selfieFileName(new Date()), { type: 'image/jpeg' });
        this.print = new PhotoPrint(this.host.ui, file, () => this.goHome());
      },
      'image/jpeg',
      0.92,
    );
  }

  private goHome(): void {
    if (this.phase === 'home' || this.ended) return;
    this.print = null;
    this.flash.style.opacity = '0';
    this.glide.start(this.camera, this.host.player.position);
    this.enter('home');
  }
}

/** Width of the picture the light is judged by, pixels. */
const SMALL = 160;
/** How much of the light her skin gives back in a good picture of her: what a cloudless afternoon in the park measures. */
const WELL_LIT = 0.5;
const MOST_LIFT = 6;

/**
 * How many times brighter the photo is than the park, for a face that measures
 * `seen` with skin of `skin`: against her own skin, so a dark one is never
 * taken for a dark place. Never less than one.
 */
export function flashLift(seen: number, skin: number): number {
  return MathUtils.clamp((WELL_LIT * skin) / Math.max(seen, 1e-4), 1, MOST_LIFT);
}

/** How bright her face is in `picture`: the middle one of the pixels from her brow to her chin. */
function faceLight(picture: HTMLCanvasElement): number {
  const { width, height } = picture;
  const wide = Math.round(width * 0.16);
  const tall = Math.round(height * 0.24);
  const data = picture.getContext('2d')!.getImageData(Math.round((width - wide) / 2), Math.round(height * 0.6), wide, tall).data;
  const light: number[] = [];
  for (let i = 0; i < data.length; i += 4) light.push(luminance(TINT.setRGB(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255, SRGBColorSpace)));
  return light.sort((a, b) => a - b)[light.length >> 1]!;
}

function luminance({ r, g, b }: Color): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const TINT = new Color();

/** Up from under the picture, a little past its place, and back to it. */
function jumpUp(t: number): number {
  const k = 1.7;
  const back = t - 1;
  return 1 + (k + 1) * back * back * back + k * back * back;
}

const TURN = new Quaternion();
const AT = new Vector3();
const LOOK = new Matrix4();
const FORWARD = new Vector3(0, 0, 1);
