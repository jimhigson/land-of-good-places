import { Color, MathUtils, Matrix4, PerspectiveCamera, Quaternion, SRGBColorSpace, Vector3, type Object3D } from 'three';
import { CloseUp } from '../art/closeUp';
import { createSelfiePhone } from '../art/models/selfiePhone';
import { smoothstep } from '../core/mathUtils';
import { RideGlide } from '../core/rideGlide';
import { besideLine } from '../core/besideLine';
import { KID_HEAD_HEIGHT } from '../art/models/kid';
import { SWINGS, type Ball, type Swing } from './clearSwing';
import type { PlayerControls, VirtualButtons } from '../core/input/PlayerControls';
import { selfiesToLookFor, type CharacterStore } from '../state';
import type { Screens } from '../core/input/Screens';
import { besideHer, sightsNear, whatShows } from './inPhoto';
import type { ParadeMember } from '../entities/parade/ParadeMember';
import type { Physics } from '../physics/Physics';
import { upFor } from '../world/up';
import { setDataFlag } from '../ui/dataFlag';
import { Shutter } from './Shutter';
import { playShutter } from '../ui/chime';
import { phoneHand, reachForPhone } from './phoneArm';
import { KeptView, outOfHerEyes, SeatFrame, seenFromHerEyes, type RideSeat, type SelfieSubject } from './rideSeat';
import { luminance, PhoneLight, photoLight } from './phoneLight';
import { PhotoPrint } from './PhotoPrint';
import { betweenBands, HALF_FRAME, PHOTO_ASPECT, PHOTO_HEIGHT, PHOTO_WIDTH } from './photoShape';
import { selfieFileName } from './savePhoto';

/**
 * **A selfie** (#1072) — Jim: *"the player get a picture of their face, with
 * the park or whatever is behind them showing, smiling, with their pets jumping
 * into the frame too. It shows the photo and gives the option to save or
 * skip."*
 *
 * The park holds still ({@link Selfie.holdsPark}). She takes a phone out and
 * holds it up; the camera comes round to it and becomes it (`phoneArm.ts`), she
 * smiles, her pets jump up into the picture round her, and the
 * photo is shown to keep or not. Then the camera draws back out of the phone,
 * she puts it away, and everything is where it was.
 *
 * **Nothing she owns is moved.** She and her pets are posed only for the
 * drawing: {@link Selfie.unpose} puts every one back before the park next
 * asks where they are, and {@link Selfie.pose} sets them again after it has.
 *
 * The picture is taken by the game's own drawing of the park, at the photo's
 * own size. In the dark, and outside by night, it is lit by the phone's flash
 * (`phoneLight.ts`), and so is the park on the screen as it goes.
 *
 * **On a ride nothing waits** ({@link SelfieHost.seat}, `rideSeat.ts`): she and
 * the lens are measured afresh every frame from wherever it has carried her.
 */

const COME_ROUND = 1.5;
/** Shares of that: the arm is out by the first; the camera is at the phone by the second, and going into it from the third on. */
const ARM_OUT = 0.42;
const AT_PHONE = 0.85;
const INTO_PHONE = 0.45;
/** Nobody on a ride with her is drawn whose head is this near the line from her face to the lens, or this far past the lens, metres. */
const ROOM = { beside: 1.05, past: 0.75 } as const;
/** A lowered lens is no further than this below level with her face, degrees. */
const LEAST_UP = 4;
/** By this much of the way into it the phone is out of the view, below and behind the lens. */
const PHONE_PASSED = 0.8;
/** The bands come in over these shares: shut before the phone comes up close, where her arm would run on down a tall screen. */
const BANDS = { from: 0.2, shut: 0.68 } as const;
const FIRST_PET = 1.15;
const BETWEEN_PETS = 0.09;
const JUMP = 0.5;
/** On her feet, carried this far in one frame she is somewhere else, metres. */
const ELSEWHERE = 3;
const GO_HOME = 1.15;
const PETS_DOWN = 0.3;

/** From her face to the lens, as far as there is room for: what her arm reaches (`phoneArm.ts`). */
const REACHES = [1.25, 1.05] as const;
/** The middle of her face over the middle of her head's own joint, metres. */
const FACE_UP = 0.36;
/** The lens from there, metres: down to where her hand has it, and to the side away from that arm, so the arm comes in beside her chin. */
const LENS = { down: 0.1, aside: 0.16 } as const;
/** What it looks at, this far under the middle of her face: under a tall hat, over the arm that holds it. */
const AIM_DOWN = 0.2;
/** Her pets are drawn this share of the way from the lens to her, so nothing beside her is in front of them. */
const PETS_AT = 0.62;
/** Everything this far in front of her is drawn, metres, however far off the lens is. */
const NEAR_HER = 2.4;
/** What a sight beside her is worth in a view of her, and how far she turns for one, degrees. */
const WORTH = 2.5;
const TURNS_FOR_A_SIGHT = 60;
/** Clear air the lens and the pets need. */
const CLEAR = 0.3;

/**
 * Where each pet jumps up to: across and up the picture, −1 to 1, and how big
 * it may be, as a share of the picture's half-height. Her face and hair have
 * the middle; the first few are the biggest. The first is on the side her arm
 * is not, and none is over the arm.
 */
type Place = readonly [x: number, y: number, size: number];
const FEW: readonly Place[] = [
  [0.63, -0.36, 0.76],
  [-0.66, -0.36, 0.72],
  [0.68, 0.46, 0.6],
  [-0.68, 0.46, 0.6],
];
const MANY: readonly Place[] = [
  [0.65, -0.1, 0.5],
  [-0.65, -0.1, 0.5],
  [0.69, 0.52, 0.46],
  [-0.69, 0.52, 0.46],
  [0.73, -0.64, 0.42],
  [-0.73, -0.64, 0.42],
  [0.42, 0.74, 0.34],
  [-0.42, 0.74, 0.34],
];

/** Where the camera comes to the phone from: over it, metres, and up over its top; and half the height it sees between the bands there, a metre off. */
const OVER = { start: 0.45, top: 0.32, view: 0.62 } as const;

/** How far out from the middle of a child's head her hair goes, all but the tips of the widest, metres (measured, 30 Dec 2026). */
const HEAD_ROUND = 0.88;
/** Behind her by this much, metres, another child is part of the park again. */
const FAR_ENOUGH = 3.5;

/**
 * How much another child spoils the picture taken from `reach` along `way`:
 * between her and the lens, or right at the lens, a great deal; right behind her, where that big face
 * would fill the space beside hers, less the further off; out of it, nothing.
 * `from` is from her face to that child.
 */
export function inTheWay(from: Readonly<Vector3>, way: Readonly<Vector3>, side: Readonly<Vector3>, reach: number): number {
  const behind = -from.dot(way);
  const depth = reach + behind;
  // Beyond the lens she is out of the picture, but it must not be held out into her hair.
  if (depth < -HEAD_ROUND || behind > FAR_ENOUGH) return 0;
  // Half the picture there, and half a child.
  if (Math.abs(from.dot(side)) > (HALF_FRAME * PHOTO_ASPECT * Math.max(0, depth)) / reach + 0.6) return 0;
  return behind < 0 ? 5 : 3 * (1 - behind / FAR_ENOUGH);
}

/** Pet `index` of `count`'s place. */
export function petPlace(index: number, count: number): Place {
  return (count <= FEW.length ? FEW : MANY)[index]!;
}

export { asPerspective, RIDE_LENSES } from './rideSeat';


export interface SelfieHost {
  readonly player: SelfieSubject;
  /** The ride she takes it on; none, on her own feet. The park goes on for either. */
  readonly seat?: RideSeat;
  /** She is still where she took it out: on that ride, or on her own feet in that place. */
  holding(): boolean;
  /** Whoever else `blocks` says is in the way, by the middle of her head, is not drawn; `null`: everybody is. */
  makeRoom(blocks: ((head: Vector3) => boolean) | null): void;
  /** The companions out with her, whether or not there is room for all of them round her now. */
  companions(): readonly ParadeMember[];
  /** Where the other children stand, their feet; and how tall each is with all that is on her head. */
  others(): readonly { readonly feet: Readonly<Vector3>; readonly height: number }[];
  /** What hides her and is not solid: leaves, the rides' tracks, strings of lights (`World.seenNotSolid`). */
  airy(): readonly Ball[];
  readonly physics: Physics;
  readonly input: PlayerControls & VirtualButtons;
  readonly ui: HTMLElement;
  /** The camera it is drawn through but for the selfie: the park's, or a ride's. */
  home(): PerspectiveCamera;
  /** The screen's own shape. */
  aspect(): number;
  /** The park drawn through `camera` at this size, once, as a picture of its own, `exposure` times as bright; `sameShadows`: with those of the last one. */
  picture(camera: PerspectiveCamera, width: number, height: number, exposure: number, sameShadows?: boolean): HTMLCanvasElement;
  /** Her skin's own colour. */
  skin(): number;
  /** Outside, and night by the game's own clock. */
  night(): boolean;
  /** There is a photo of her, and `seen` are the selfies it is by what shows in it (`selfiesToLookFor`). */
  taken(seen: readonly string[]): void;
  /** Everything is as it was. */
  finished(): void;
  /** Whose book the photo goes in: player one's without it (`state/selfies.ts`). */
  readonly store?: CharacterStore;
  /** What works the photo's Save and Skip: the game's one set of screens without it; a second child's own with it. */
  readonly screens?: Screens;
}

/** Somewhere the photo can be taken from: turned `turn` degrees from the way she faces, `reach` from her face. */
interface View {
  readonly turn: number;
  readonly reach: number;
  readonly score: number;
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
  private readonly closeUp = new CloseUp();
  /** Where the camera is going: over the top of the phone, then into it. */
  private readonly comingIn = new PerspectiveCamera();
  private readonly phone = createSelfiePhone();
  private readonly hand: 1 | -1;
  /** The lens in her hand. */
  private readonly lens = new PerspectiveCamera(50, 1, 0.1, 6000);
  private readonly pets: readonly ParadeMember[];
  private readonly kept: Kept[] = [];
  private readonly flash: HTMLElement;
  private readonly light = new PhoneLight();
  /** The photo, while the flash of it is still going. */
  private waiting: (() => void) | null = null;
  private print: PhotoPrint | null = null;
  private phase: Phase = 'pose';
  private t = 0;
  /** How far she and the camera are from as they were (0) to the lens of the phone (1), at a steady rate. */
  private along = 0;
  /** {@link along} when they turned for home. */
  private leftAt = 1;
  /** Seconds since she took it out, until they turn for home. */
  private posing = 0;
  /** No swing of the camera for whoever's device asks for none: it cuts to the phone and back. */
  private readonly still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  /** Seconds since the start, for the bobbing. */
  private clock = 0;
  private readonly shutter: Shutter;
  /** The shutter was pressed: the photo is of this very frame. */
  private pressed = false;
  readonly face = new Vector3();
  private readonly up = new Vector3();
  /** The way she sits or stands, before she turns to the lens. */
  private readonly facing = new Quaternion();
  private readonly seat: RideSeat | null;
  /** How big she is drawn: in the Rail Race and in a dodgem not as she is in the park. */
  private size = 1;
  private readonly seatFrame = new SeatFrame();
  /** The ride's camera, as long as it is the one it was. */
  private readonly homeView = new KeptView();
  /** She is out of its hands: the view goes home from where it was, and nobody is posed. */
  private left = false;
  /** …and is there. A photo may still be up over it. */
  private back = false;
  /** Turned this far from the way she was facing, for a better view behind her. */
  private turn = 0;
  private reach: number = REACHES[0];
  private ended = false;
  /** The way the camera comes in and goes out by. */
  private swing: Swing = SWINGS[0]!;

  constructor(host: SelfieHost) {
    this.host = host;
    this.camera = this.glide.camera;
    this.seat = host.seat ?? null;
    this.pets = host.companions().slice(0, this.seat ? FEW.length : MANY.length);
    const { model, stringHand, umbrella, group } = host.player;
    const inRight = stringHand > 0 || model.holdAnchor.children.some((held) => held.visible);
    this.hand = phoneHand(inRight, stringHand < 0 || umbrella > 0.05);
    if (this.seat) this.followSeat(0);
    else {
      const { views, hiding } = this.look();
      this.holdLens(views[0]!);
      this.glide.start(host.home(), host.player.position);
      this.chooseSwing(views, hiding);
    }
    sceneOf(group).add(this.phone);
    this.seat?.settled?.(this.lens);
    host.player.model.setExpression('happy');
    this.flash = document.createElement('div');
    this.flash.className = 'selfie-flash';
    host.ui.append(this.flash);
    this.shutter = new Shutter(host.ui, () => host.input.pressVirtual('photo'));
    this.advanceCamera();
  }

  /** She is holding the pose, or getting into it: there is something to call off. */
  get held(): boolean {
    return this.phase === 'pose' && !this.left && !this.ended;
  }

  /** What to draw through, or null once the view is back and only the photo is up. */
  get view(): PerspectiveCamera | null {
    return this.back ? null : this.camera;
  }

  /** Where it has got to, for the checks. */
  get state(): Phase | 'over' {
    return this.ended ? 'over' : this.phase;
  }

  /** The shares of the screen's width and height the picture has, between the black bands (`photoShape.ts`). */
  get between(): ReturnType<typeof betweenBands> {
    return betweenBands(this.host.aspect(), this.ended ? 0 : this.still || this.seat?.from === 'show' ? 1 : smoothstep(BANDS.from, BANDS.shut, this.along));
  }

  /** Each pet's place in the picture as posed, for the checks. */
  get posed(): readonly { readonly uid: string; readonly root: Object3D }[] {
    return this.pets.map((pet) => ({ uid: pet.uid, root: pet.root }));
  }

  get photoLens(): PerspectiveCamera {
    return this.lens;
  }

  /** The phone in her hand, for the checks. */
  get heldPhone(): Object3D {
    return this.phone;
  }

  /**
   * The keys, the pad and the buttons on the screen: Space, A, P and LB take the photo, Escape, B and the ✕ call it off, and
   * nothing else is for anything. Then the photo's own buttons (false: they are `Screens`'). The use button comes by
   * `InteractRouter`, to {@link shoot}.
   */
  control(): boolean {
    if (this.print || this.left) return false;
    const { input } = this.host;
    if (this.held && (input.justPressed('menu') || input.justPressed('cancel'))) this.goHome();
    else if (input.justPressed('photo') || input.justPressed('jump')) this.shoot();
    return true;
  }

  /** The shutter: one photo, once the camera is in. Before that, and after, a press is for nothing. */
  shoot(): void {
    if (this.held && this.along === 1) this.pressed = true;
  }

  /** One frame, wall-clock seconds. After the park's frame, before it is drawn. */
  update(dt: number): void {
    if (this.ended) return;
    if (!this.left) {
      if (!this.host.holding() || (this.seat && this.phase === 'home' && this.homeView.changed(this.host.home()))) this.leaveSeat();
      else if (this.seat) this.followSeat(dt);
      else this.followFeet(dt);
    }
    if (this.left) {
      this.shine(dt);
      this.goBack(dt);
      return;
    }
    this.t += dt;
    this.clock += dt;
    if (this.phase !== 'home') this.posing += dt;
    this.along = this.phase === 'home' ? Math.max(0, this.leftAt - this.t / GO_HOME) : this.phase === 'pose' ? Math.min(1, this.t / COME_ROUND) : 1;
    // Through her own eyes, before the view turns to whoever sits beside the phone.
    this.host.makeRoom(this.along > (this.seat?.from === 'eyes' ? 0.12 : INTO_PHONE) ? this.blocks : null);
    if (this.phase === 'home' && this.along <= 0) {
      this.end();
      return;
    }
    this.pose();
    this.closeUp.update(this.host.player.model.root);
    this.advanceCamera();
    this.hideFromEyes();
    if (this.pressed && this.held) {
      this.take();
      this.enter('flash');
    }
    this.shine(this.phase === 'flash' && this.t === 0 ? 0 : dt);
    this.shutter.show(this.held && this.along === 1, this.host.aspect());
    // The ride's own words and faces make way for the picture (`style.css`).
    setDataFlag(this.host.ui, 'selfie', String(this.phase !== 'home'));
  }

  /** Her own light: the screen's glow as she holds it up, and the one flash, on her and, a little burst of it, at the lens. */
  private shine(dt: number): void {
    this.light.shine(dt, this.lens.position, this.lens.position.distanceTo(this.face), smoothstep(ARM_OUT, 1, this.along));
    const { wide, tall } = this.between;
    // Over the picture, not the black beside it.
    this.flash.style.inset = `${((1 - tall) * 50).toFixed(2)}% ${((1 - wide) * 50).toFixed(2)}%`;
    this.flash.style.opacity = this.left ? '0' : this.light.left.toFixed(3);
    if (this.light.left > 0 || !this.waiting) return;
    this.waiting();
    this.waiting = null;
  }

  /** Taken, and not yet a picture to show. */
  private making = false;

  /** Before the park's next frame: everybody back where the park has them. */
  unpose(): void {
    // The last kept first: what was kept twice goes back to what it was at first.
    for (const { object, position, quaternion, scale, visible } of this.kept.reverse()) {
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
    this.closeUp.end();
    this.ended = true;
    this.light.off();
    this.waiting = null;
    this.print?.dispose();
    this.print = null;
    this.flash.remove();
    this.shutter.dispose();
    this.phone.removeFromParent();
    this.host.player.model.setExpression('neutral');
    if (!this.left) this.letGo();
    this.host.finished();
  }

  // -------------------------------------------------------------- internals

  private enter(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
  }

  /** How far below the way she faces the lens is, degrees: the seat's, but never far under level, where the slide she lies on and the ground at its end are. */
  private lowNow = 0;

  /** Where the ride has carried her, and the lens with her. */
  private followSeat(dt: number): void {
    const { seat } = this;
    const { group, model } = this.host.player;
    if (!seat) return;
    this.size = model.root.getWorldScale(AT).y;
    this.seatFrame.follow(group, model.root, model.head, FACE_UP * this.size, dt);
    this.face.copy(this.seatFrame.face);
    this.facing.copy(this.seatFrame.facing);
    this.up.set(0, 1, 0).applyQuaternion(this.facing); // flat-ok: her own frame's up, turned into the world
    if (seat.low) {
      const faces = new Vector3(0, 0, 1).applyQuaternion(this.facing).dot(upFor(this.face.x, this.face.y, this.face.z));
      this.lowNow = Math.min(seat.low, MathUtils.radToDeg(Math.asin(MathUtils.clamp(faces, -1, 1))) + LEAST_UP);
    }
    this.holdLens({ turn: seat.turn ?? 0, reach: (seat.reach ?? REACHES[1]) * this.size, score: 0 });
    if (seat.from === 'outside') this.glide.start(this.homeView.of(this.host.home(), group), this.face);
  }

  /** Whether whoever has her head there is between the lens and her face, or so close to the lens as to be all there is. Behind her she is in the picture. */
  private readonly blocks = (head: Vector3): boolean => {
    const { size } = this;
    const to = WAY.copy(this.lens.position).sub(this.face);
    const far = to.length();
    const from = SPOT.copy(head).sub(this.face);
    const along = from.dot(to.divideScalar(far));
    if (along < far * 0.3 || along > far + ROOM.past * size) return false;
    return from.addScaledVector(to, -along).length() < ROOM.beside * size;
  };

  /** On her feet she breathes, and may be nudged by whoever walks by: the lens with her. Carried off elsewhere, she is out of it. */
  private followFeet(dt: number): void {
    const { group, model } = this.host.player;
    const was = SPOT.copy(this.face);
    this.seatFrame.follow(group, model.root, model.head, FACE_UP, dt);
    this.face.copy(this.seatFrame.face);
    if (was.distanceTo(this.face) > ELSEWHERE) {
      this.leaveSeat();
      return;
    }
    this.facing.copy(this.seatFrame.facing);
    this.up.set(0, 1, 0).applyQuaternion(this.facing); // flat-ok: her own frame's up, turned into the world
    this.holdLens({ turn: this.turn, reach: this.reach, score: 0 });
    // From, and back to, wherever the park's own camera has got to.
    this.glide.start(this.host.home(), this.host.player.position);
  }

  /** The others, and the ride's own view, as they were. */
  private letGo(): void {
    setDataFlag(this.host.ui, 'selfie', 'false');
    this.host.makeRoom(null);
    this.seat?.over?.();
  }

  /** The ride has put her down, she is somewhere else, or the way home has gone: from where the view is now to wherever the park's is. */
  private leaveSeat(): void {
    this.unpose();
    this.letGo();
    this.shutter.show(false, this.host.aspect());
    this.left = true;
    this.leftAt = this.along;
    this.t = 0;
    this.phone.removeFromParent();
    this.flash.style.opacity = '0';
    this.glide.start(this.camera.clone(), this.face);
  }

  private goBack(dt: number): void {
    this.t += dt;
    const k = Math.min(1, this.t / GO_HOME);
    this.along = this.leftAt * (1 - k);
    // Put down where she can be seen, whatever the ride has still to do about it.
    if (this.seat?.from === 'eyes' && !this.host.holding()) {
      const { group } = this.host.player;
      this.keep(group);
      group.visible = true;
    }
    if (!this.back) this.glide.blend(this.host.home(), this.host.player.position, this.still ? 1 : smoothstep(0, 1, k));
    if (k < 1) return;
    this.back = true;
    if (!this.print && !this.making) this.end();
  }

  /** Coming out of her own eyes, nothing of hers that they do not see. */
  private hideFromEyes(): void {
    if (this.seat?.from !== 'eyes') return;
    const { group, model } = this.host.player;
    const seen = seenFromHerEyes(this.camera, this.face, this.lens, this.size);
    group.visible = this.along > 0;
    if (!seen.phone) this.phone.visible = false;
    if (seen.face) return;
    for (const near of [model.head, this.hand > 0 ? model.leftArm : model.rightArm]) {
      // Put back with the rest: {@link pose} has kept neither arm of these.
      this.keep(near);
      near.visible = false;
    }
  }

  /** Where she is, what may hide her that is not solid, and the views there are of her. */
  private look(): { readonly views: readonly View[]; readonly hiding: readonly Ball[] } {
    const { player } = this.host;
    player.group.updateWorldMatrix(true, true);
    this.facing.copy(player.group.quaternion);
    this.up.set(0, 1, 0).applyQuaternion(this.facing); // flat-ok: her own frame's up, turned into the world
    player.model.head.getWorldPosition(this.face).addScaledVector(this.up, FACE_UP);
    const airy = this.host.airy().filter(({ at, radius }) => at.distanceTo(this.face) < FAR_OFF + radius);
    // A ball for her body and arms, one for her head and hair, and one up to the top of her hat.
    const others = this.host.others().flatMap(({ feet, height }) => [
      { at: feet.clone().addScaledVector(this.up, 1.1), radius: 0.75 },
      { at: feet.clone().addScaledVector(this.up, KID_HEAD_HEIGHT), radius: HEAD_ROUND },
      { at: feet.clone().addScaledVector(this.up, height - HEAD_ROUND), radius: HEAD_ROUND },
    ]);
    return { views: this.frameUp(airy), hiding: [...others, ...airy] };
  }

  /**
   * Where the lens can go, the best first: in front of her face, as she is facing unless there
   * is something in the way there or right behind her — then she turns, no
   * further than she needs, to where it is open.
   */
  private frameUp(hiding: readonly Ball[]): View[] {
    const { player, physics } = this.host;
    const ahead = new Vector3(0, 0, 1).applyQuaternion(player.group.quaternion);
    const way = new Vector3();
    const side = new Vector3();
    const clear = (from: Vector3, to: Vector3, radius = CLEAR): boolean => physics.sweepClear(radius, from.x, from.y, from.z, to.x, to.y, to.z, { people: false });
    const from = new Vector3();
    const to = new Vector3();
    const views: View[] = [];
    const others = this.host.others();
    const sights = sightsNear(sceneOf(player.group), this.face);
    for (const reach of REACHES) {
      for (let step = 0; step < 18; step += 1) {
        const turn = (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * 20;
        way.copy(ahead).applyAxisAngle(this.up, MathUtils.degToRad(turn));
        side.crossVectors(this.up, way);
        // From just off her face out to the lens: nothing may be in that.
        if (!clear(from.copy(this.face).addScaledVector(way, 0.5), to.copy(this.face).addScaledVector(way, reach))) continue;
        // Room at each side for the pets, and a view behind her.
        let score = -Math.abs(turn) / 60;
        // Leaves over the lens are not solid, and hide her as well.
        if (hiding.some(({ at, radius }) => besideLine(at, from, to) < radius)) score -= 6;
        for (const { feet } of others) score -= inTheWay(to.copy(feet).sub(this.face), way, side, reach);
        // Something she may want in it, beside her and not behind her head: worth a small turn.
        if (Math.abs(turn) <= TURNS_FOR_A_SIGHT) for (const sight of sights) score += WORTH * besideHer(sight, this.face, way, side, reach);
        for (const x of [-1, 1]) {
          for (const down of [0, 0.75]) {
            if (clear(from.copy(this.face).addScaledVector(way, reach), to.copy(this.face).addScaledVector(way, reach * (1 - PETS_AT)).addScaledVector(side, x * 0.8).addScaledVector(this.up, -down))) score += 1;
          }
          for (const far of [1.6, 4, 9]) {
            if (clear(from.copy(this.face).addScaledVector(side, x * 0.7), to.copy(this.face).addScaledVector(side, x * (0.7 + far * 0.4)).addScaledVector(way, -far), 0.1)) score += 0.7;
          }
        }
        views.push({ turn, reach, score });
      }
      if (views.length > 0) break;
    }
    // Walled in on every side: as she stands, as near as it goes.
    if (views.length === 0) views.push({ turn: 0, reach: REACHES[REACHES.length - 1]!, score: 0 });
    // The first of the best is the one with the least turn: `sort` keeps their order.
    return views.sort((a, b) => b.score - a.score);
  }

  private holdLens({ turn, reach }: View): void {
    this.turn = turn;
    this.reach = reach;
    const { size, seat } = this;
    const way = new Vector3(0, 0, 1).applyQuaternion(this.facing);
    const side = new Vector3();

    way.applyAxisAngle(this.up, MathUtils.degToRad(turn));
    side.crossVectors(this.up, way);
    // Down towards her lap, for a face that looks up at the sky.
    way.applyAxisAngle(side, MathUtils.degToRad(this.lowNow));
    // Her right is −X as she faces +Z, and the model's right arm is at +X: `hand` is that sign.
    this.lens.position.copy(this.face).addScaledVector(way, this.reach).addScaledVector(this.up, -LENS.down * size).addScaledVector(side, -this.hand * LENS.aside * size);
    this.lens.up.copy(this.up);
    this.lens.lookAt(AT.copy(this.face).addScaledVector(this.up, -AIM_DOWN * size));
    if (seat?.up) this.lens.rotateX(MathUtils.degToRad(seat.up));
    if (seat?.aside) this.lens.rotateY(MathUtils.degToRad(seat.aside * Math.sign(turn)));
    this.lens.near = 0.05 * size;
    this.shapeLens(this.host.aspect());
    this.lens.updateMatrixWorld();
  }

  /** The lens for a screen of this shape: the photo is what is between the bands, or all its height. */
  private shapeLens(aspect: number): void {
    this.lens.aspect = aspect;
    this.lens.fov = MathUtils.radToDeg(2 * Math.atan((HALF_FRAME * this.size) / betweenBands(aspect).tall / this.reach));
    this.lens.updateProjectionMatrix();
  }

  private advanceCamera(): void {
    this.shapeLens(this.host.aspect());
    const into = this.viewAt(this.along, this.swing);
    this.phone.visible = this.along > 0 && into < PHONE_PASSED;
  }

  /** Puts the camera where it is at `along` by `swing`: how far into the phone that is. */
  private viewAt(along: number, swing: Swing): number {
    const into = this.still ? (along >= ARM_OUT ? 1 : 0) : smoothstep(INTO_PHONE, 1, along);
    this.comeIn(into, swing.behind);
    if (this.seat && this.seat.from !== 'outside') {
      if (this.seat.from === 'eyes') outOfHerEyes(this.camera, this.homeView.of(this.host.home(), this.host.player.group), this.lens, this.face, this.still ? into : along);
      else {
        // A cut, as from any of the show's pictures to the next: straight into the phone as she turns to it.
        this.camera.copy(this.lens, false);
        this.camera.updateMatrixWorld(true);
        return 1;
      }
      return into;
    }
    const k = this.still ? into : smoothstep(0, AT_PHONE, along);
    const { lead, over, otherWay } = swing;
    const round = smoothstep(AT_PHONE * lead, AT_PHONE, along);
    const near = smoothstep(0, AT_PHONE * (1 - lead), along);
    this.glide.blend(this.comingIn, this.seat ? this.face : this.host.player.position, k, this.still || swing === SWINGS[0] ? undefined : { round, near, over: over * Math.sin(Math.PI * k), otherWay });
    // Where nothing clear was found it may pass through a stall or a tree: nothing
    // much nearer the lens than she is gets drawn, but the ground in the picture.
    const away = this.camera.position.distanceTo(this.face);
    const tall = 2 * away * Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    this.camera.near = Math.max(this.lens.near, away - Math.max(NEAR_HER, tall * 1.3));
    this.camera.updateProjectionMatrix();
    return into;
  }

  /** The plainest way in with nothing between the camera and her face or the phone, from the best view with one; or the one with least. */
  private chooseSwing(views: readonly View[], hiding: readonly Ball[]): void {
    if (this.still) return;
    let least = Infinity;
    let best = views[0]!;
    // Another view than the best only if it is nearly as good, and then not by the oddest ways.
    const good = views.filter(({ score }) => score > views[0]!.score - NEARLY_AS_GOOD).slice(0, MOST_VIEWS);
    for (const view of good) {
      this.holdLens(view);
      for (const swing of view === views[0] ? SWINGS : PLAINER) {
        const hidden = this.hiddenBy(swing, hiding, least);
        if (hidden >= least) continue;
        least = hidden;
        best = view;
        this.swing = swing;
        if (hidden === 0) return;
      }
    }
    this.holdLens(best);
  }

  /** At how many looks along `swing` something hides her face or the phone; no more than `most` are counted. */
  private hiddenBy(swing: Swing, hiding: readonly Ball[], most: number): number {
    let hidden = 0;
    for (let step = 4; step < LOOKS && hidden < most; step += 1) {
      const along = step / LOOKS;
      this.viewAt(along, swing);
      if (this.mostlyHides(this.face, ROUND_HER_FACE, hiding)) hidden += 1;
      if (along > ARM_OUT * 0.6 && this.mostlyHides(this.lens.position, ROUND_THE_LENS, hiding)) hidden += 1;
    }
    return hidden;
  }

  /** Whether more than half of what is `round` a spot is out of the camera's sight: a roof's edge across her chin still leaves her in the picture. */
  private mostlyHides(middle: Readonly<Vector3>, round: readonly (readonly [number, number])[], balls: readonly Ball[]): boolean {
    if (!this.hides(middle, balls)) return false;
    ASIDE.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    // Only what is by that line can be by the ones beside it.
    const near = balls.filter(({ at, radius }) => besideLine(at, this.camera.position, middle) < radius + 1);
    const most = (round.length + 1) / 2;
    let hidden = 1;
    for (const [i, [across, higher]] of round.entries()) {
      if (hidden > most || hidden + round.length - i <= most) break;
      if (this.hides(SPOT.copy(middle).addScaledVector(ASIDE, across).addScaledVector(this.up, higher), near)) hidden += 1;
    }
    return hidden > most;
  }

  /** Whether anything drawn is between the camera as it is and `target`. */
  private hides(target: Readonly<Vector3>, balls: readonly Ball[]): boolean {
    const to = SIGHT_TO.copy(target).sub(this.camera.position);
    const far = to.length();
    to.multiplyScalar(1 / far);
    // Nothing nearer than the camera draws, and nothing of her own.
    const from = SIGHT_FROM.copy(this.camera.position).addScaledVector(to, Math.min(far, this.camera.near));
    to.multiplyScalar(Math.max(0, far - HER_OWN)).add(this.camera.position);
    if (from.distanceTo(target) <= HER_OWN) return false;
    return balls.some(({ at, radius }) => besideLine(at, from, to) < radius) || !this.host.physics.sweepClear(SIGHT, from.x, from.y, from.z, to.x, to.y, to.z, { people: false });
  }

  /**
   * {@link comingIn}, `into` (0 to 1) of the way from behind and above the phone, with it and her face both
   * in view, to its lens: over its top and down, so that it slides out under the picture and is behind the
   * lens before the lens is there.
   */
  private comeIn(into: number, behind: number): void {
    const { lens, comingIn: camera } = this;
    const out = 1 - into;
    AT.set(0, OVER.start * out * out + OVER.top * 2 * out * into, behind * out * out).multiplyScalar(this.size);
    camera.position.copy(AT).applyQuaternion(lens.quaternion).add(lens.position);
    LOOK.lookAt(camera.position, AT.copy(this.face).lerp(lens.position, 0.4), this.up);
    camera.up.copy(this.up);
    camera.quaternion.setFromRotationMatrix(LOOK).slerp(lens.quaternion, into);
    camera.aspect = lens.aspect;
    camera.near = lens.near;
    camera.far = lens.far;
    const wide = Math.tan(MathUtils.degToRad(lens.fov / 2));
    camera.fov = MathUtils.radToDeg(2 * Math.atan(MathUtils.lerp(OVER.view / betweenBands(lens.aspect).tall, wide, into)));
    camera.updateProjectionMatrix();
  }

  private keep(object: Object3D): void {
    this.kept.push({ object, position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone(), visible: object.visible });
  }

  private readonly keepIt = (object: Object3D): void => this.keep(object);

  /** Everybody set for the drawing: her turned to the lens, her pets up in the air. */
  private pose(): void {
    this.unpose();
    const { group, model } = this.host.player;
    const lift = smoothstep(0, ARM_OUT, this.along);
    this.keep(group);
    this.keep(model.head);
    group.quaternion.premultiply(TURN.setFromAxisAngle(this.up, MathUtils.degToRad(this.turn) * lift));
    model.head.rotation.z += 0.08 * lift;
    if (this.seat) this.lookUp(lift);
    reachForPhone(model, this.hand, this.lens, this.phone, lift, this.seat !== null || (model.wheelchair?.out ?? false), this.keepIt, this.size);

    const home = this.phase === 'home';
    const reach = this.reach * PETS_AT;
    const half = HALF_FRAME * PETS_AT * this.size;
    // Half the picture's height on the screen now, in halves of the photo's: they come up from under it.
    const between = this.between.tall / betweenBands(this.host.aspect()).tall;
    this.pets.forEach((pet, index) => {
      const [x, y, size] = petPlace(index, this.pets.length);
      const jumped = Math.min(1, (this.posing - FIRST_PET - index * BETWEEN_PETS) / JUMP);
      const up = home ? jumped - this.t / PETS_DOWN : jumped;
      if (home && up <= 0) return;
      this.keep(pet.root);
      if (up <= 0) {
        // Still where it stands, unless it had no room to stand.
        return;
      }
      const risen = jumpUp(up);
      // Its ears and tail reach past the body it stands on.
      const wide = Math.max(pet.height, pet.bodyRadius * 2.6);
      // As big as its place has room for: no pet so small it is missed.
      const scale = Math.min(1.5 * this.size, (size * half) / wide);
      const bob = Math.sin(this.clock * 5 + index * 1.7) * 0.02 * this.size;
      const across = x * -this.hand * half * PHOTO_ASPECT;
      const over = MathUtils.lerp(-0.75 - between, y, risen) * half + bob - (pet.height * scale) / 2;
      AT.set(across, over, -reach).applyMatrix4(this.lens.matrixWorld);
      // Facing the lens, leaning out from her a little, as something mid-jump does.
      LOOK.lookAt(this.lens.position, AT, this.up);
      pet.root.quaternion.setFromRotationMatrix(LOOK).multiply(TURN.setFromAxisAngle(FORWARD, x * this.hand * 0.22 + Math.sin(this.clock * 4 + index) * 0.05));
      pet.root.position.copy(AT);
      pet.root.scale.setScalar(scale);
      pet.root.visible = true;
    });
  }

  /** Sat leaning over a lap bar or lying back, she still holds her face up to the lens. */
  private lookUp(lift: number): void {
    const { head } = this.host.player.model;
    head.parent!.updateWorldMatrix(true, false);
    const level = TURN.setFromAxisAngle(this.up, MathUtils.degToRad(this.turn)).multiply(this.facing).multiply(NOD.setFromAxisAngle(ACROSS, MathUtils.degToRad(this.lowNow) * NODS));
    head.quaternion.slerp(level.premultiply(head.parent!.getWorldQuaternion(NOD).invert()).multiply(NOD.setFromAxisAngle(FORWARD, 0.08)), lift);
  }

  /** The photo, of everything just as it is on the screen this frame. */
  private take(): void {
    playShutter();
    this.shapeLens(PHOTO_ASPECT);
    // A small picture first, to see what light there is on her but the phone's own.
    const look = (sameShadows = false): HTMLCanvasElement => this.light.without(() => this.host.picture(this.lens, SMALL, SMALL / PHOTO_ASPECT, 1, sameShadows));
    const small = look();
    const { flash, exposure } = photoLight(faceLight(small), new Color(this.host.skin()), this.host.night());
    const seen = whatShows(sceneOf(this.host.player.group), small, () => look(true), selfiesToLookFor(this.host.store));
    const photo = (): HTMLCanvasElement => this.host.picture(this.lens, PHOTO_WIDTH, PHOTO_HEIGHT, exposure);
    if (flash) this.light.fire();
    this.shine(0);
    const canvas = flash ? photo() : this.light.without(photo);
    this.making = true;
    canvas.toBlob(
      (blob) => {
        if (this.ended) return;
        if (!blob) {
          this.making = false;
          console.error('Land of Good Places: the selfie could not be made into a picture.');
          this.goHome();
          return;
        }
        const file = new File([blob], selfieFileName(new Date()), { type: 'image/jpeg' });
        this.host.taken(seen);
        const show = (): void => {
          this.making = false;
          this.print = new PhotoPrint(this.host.ui, file, () => this.goHome(), this.host.screens);
        };
        if (this.light.left > 0) this.waiting = show;
        else show();
      },
      'image/jpeg',
      0.92,
    );
  }

  private goHome(): void {
    if (this.phase === 'home' || this.ended) return;
    this.print = null;
    this.flash.style.opacity = '0';
    // The view has gone home, or is on its way: {@link goBack} sees to the rest.
    if (this.left) return;
    this.homeView.forget();
    this.leftAt = this.along;
    this.enter('home');
  }
}

/** Whatever scene she is in: a ride may have her inside its car. */
function sceneOf(object: Object3D): Object3D {
  let top = object;
  while (top.parent) top = top.parent;
  return top;
}

/** Width of the picture the light is judged by, pixels. */
const SMALL = 160;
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

const TINT = new Color();

/** Up from under the picture, a little past its place, and back to it. */
function jumpUp(t: number): number {
  const k = 1.7;
  const back = t - 1;
  return 1 + (k + 1) * back * back * back + k * back * back;
}

/** How often along the way in it is asked whether anything hides her. */
const LOOKS = 36;
/** How thick a line of sight is, metres either side, and how much of it at her end is hers. */
const SIGHT = 0.06;
const HER_OWN = 0.3;
/** What is further from her than this is small on the screen before the camera is past it, metres. */
const FAR_OFF = 40;
/** How much worse a view may be than the best, and how many are tried, for a clear way in to it. */
const NEARLY_AS_GOOD = 1.6;
const MOST_VIEWS = 4;
const PLAINER = SWINGS.filter(({ otherWay }) => !otherWay);
const SIGHT_FROM = new Vector3();
const SIGHT_TO = new Vector3();
/** Her head from her chin to the top of her hat, as evenly as it is drawn, from the middle of her face: across and up, metres. */
const ROUND_HER_FACE: readonly (readonly [number, number])[] = [
  [-0.25, -0.25],
  [0.25, -0.25],
  [-0.35, 0],
  [0.35, 0],
  [-0.25, 0.35],
  [0, 0.35],
  [0.25, 0.35],
  [-0.12, 0.65],
  [0.12, 0.65],
  [0, 0.95],
];
/** The phone's edges, from its lens. */
const ROUND_THE_LENS: readonly (readonly [number, number])[] = [
  [-0.08, 0],
  [0.08, 0],
  [0, 0.12],
  [0, -0.12],
];
const ASIDE = new Vector3();
const SPOT = new Vector3();
const WAY = new Vector3();
const TURN = new Quaternion();
const AT = new Vector3();
const LOOK = new Matrix4();
const FORWARD = new Vector3(0, 0, 1);
const ACROSS = new Vector3(1, 0, 0);
const NOD = new Quaternion();
/** Her head goes this share of the way down to a lens held low; her eyes the rest. */
const NODS = 0.75;
