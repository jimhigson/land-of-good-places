import { Group, Mesh, MeshBasicMaterial, OctahedronGeometry, Vector3, type Box3 } from 'three';
import { PALETTE } from '../core/palette';
import { PLAYER_RADIUS } from '../core/constants';
import {
  boxCorners,
  contentFrame,
  focusForFrame,
  halfExtentsAbout,
  screenDistance,
  type ContentFrame,
  type FramedSubject,
  type WorldPoint,
} from '../core/contentFrame';
import type { ScreenBasis3D } from '../core/screenBasis';
import { DEG, Rng, turnTowards } from '../core/mathUtils';
import { decal } from '../art/style/materials';
import { notToon } from '../art/style/notToon';
import type { IsoCamera } from '../core/IsoCamera';
import { PAD_PRESS } from '../core/input/InputSystem';
import type { FrameContext } from '../core/types';
import type { Player, RideHolder } from '../entities/Player';
import { setDataFlag } from '../ui/dataFlag';
import { chipKeyHtml, SECOND_PAD_BUTTON_LABEL } from '../ui/useKey';
import type { SpeechBubble } from '../ui/SpeechBubble';
import { highlightObject, type HighlightTarget } from './highlight';
import type { InteractZone, ZoneAction } from './interact';
import type { Actor } from './players/Actor';
import { NewsBubble } from './NewsBubble';
import { StallCamera, type StallLooks } from './StallCamera';
import { TAP_FINGER_PIXELS } from './tapSpacing';

/**
 * **A stall she looks into: the one owner of how every stall that hands things
 * over is used.** The garden's key ring stand (`KeychainShop.ts`) and the
 * castle's seven mall stalls (`building/shops/MallStall.ts`) are this.
 *
 * Jim, 23 August 2026, of the key ring stand: *"You should still be able to
 * 'enter' the shop, but the menu is the camera zooming in on the wares and
 * select by clicking or tapping the one you want."* And 26 December 2026:
 * *"Inside the shopping mall, make all the stalls work like the key ring stall,
 * i.e. model it in the game and zoom in on the stall when using it, don't use
 * the menu system."*
 *
 * While it is open she is held where the shot wants her, the camera frames the
 * things on the counter, and each is an `InteractZone` of its own: a tap, the
 * mouse, a direction or the pad lights one and its chip says what pressing
 * does. A stall says what its things are and what each chip does; everything
 * else is here.
 */

/** How far from her stand counts as there, metres: nothing is asked of it while she is held. */
const REACH = 3.1;

/**
 * How fast she turns to show a thing, radians a second: far slower than her
 * walking turn, because Jim asked for a real "turn around to show you".
 */
const TURN_RATE = Math.PI / 0.85;
/** How long she stays turned before looking back at the stall. */
const SHOW_SECONDS = 1.6;
/** …and never less than this once the camera has got to her. */
const SEEN_SECONDS = 1.1;
/** Half across her, hat and hands, metres. */
const HER_REACH = 0.75;

/**
 * How much more than a bare fingertip the view leaves between two things.
 * `TAP_FINGER_PIXELS` is a minimum, and a shot framed exactly on it fails for a
 * rounding error. `check:keyring-view` asserts the bare rule, never this.
 */
const TAP_HEADROOM = 1.15;

/** How long a shopkeeper's welcome is, with the camera's way to it. */
const HELLO_SECONDS = 2.2;
/** Back within this, she has heard it: they say it, and she may choose meanwhile. */
const SAME_VISIT_SECONDS = 60;
/** A visit that ended by itself: the stall is not on offer again until she has pressed nothing for this long, seconds. */
const QUIET_SECONDS = 0.7;
/** A press that cut something short does nothing else: long enough for a tap to end. */
const PRESS_SECONDS = 0.25;

const PRESSES = ['pointerdown', 'keydown', PAD_PRESS] as const;

const SPARKLE_COUNT = 6;
const SPARKLE_SECONDS = 1.1;

const seenAt = /* @__PURE__ */ new Vector3();

/** What {@link StallView.viewZoom} needs of a camera; `IsoCamera` is one. */
export interface ViewCamera {
  zoomToFit(halfWidth: number, halfHeight: number, margin: number): number;
  zoomForPixelSize(worldMetres: number, pixels: number): number;
}

/** One thing on a stall. */
export interface StallThing {
  /** Its zone's id, and its name to the shot. */
  readonly zoneId: string;
  readonly what: string;
  /**
   * An **unscaled** wrapper with the scaled model inside: what is lit up when
   * she is on it, and what is picked.
   */
  readonly root: Group;
  /** Its own box in {@link root}'s frame, measured before anything turned it. */
  readonly ownBox: Box3;
  /** Where it is drawn, in the world. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Floor in front of it. */
  readonly standX: number;
  readonly standZ: number;
  /** Where it is chosen, when it does not stay there: a thing that is off being used. */
  readonly pickAt?: HighlightTarget;
}

export interface StallViewSpec<Thing extends StallThing> {
  /** The stall: the sparkles live in it. */
  readonly group: Group;
  /** The screen's axes at the angle it is looked at from. */
  readonly basis: ScreenBasis3D;
  /** Clear air round the frame, as a share of what is in it. */
  readonly margin: number;
  /** One thing's tap radius, metres. */
  readonly pickRadius: number;
  /** For the ride's holder: "the keychain rack". */
  readonly holding: string;
  /** What the way out is called, for a screen reader. */
  readonly closeLabel: string;
  /** One word for every thing here (`check:tap-spacing`): the chips say the rest. */
  readonly verb: string;
  /** The way she turns to show what she has just been given, radians. */
  readonly showFacing: number;
  /**
   * What the camera has to show, and when (`StallCamera.ts`). Omitted: the
   * things and her, at the park's own angle.
   */
  readonly looks?: StallLooks;
  /** The shopkeeper's welcome, which the camera goes close to hear. */
  readonly hello?: StallHello;
  /** Something more they have to say, once she can choose. */
  readonly news?: StallNews;
  /** Only there while the view is open: a screen behind the stall. */
  readonly backdrop?: Group;
  /** What pressing `thing` does **for `by`**, the child looking in (player one where none is given). */
  readonly actions: (thing: Thing, by?: Actor) => readonly ZoneAction[];
  readonly keys?: StallKeys;
  /** A tap on a thing does what its chip says, with no second press; and they stand in one row. */
  readonly atOnce?: true;
  /** As it opens and closes, whoever asked. */
  readonly onOpen?: () => void;
  readonly onClose?: () => void;
}

/** A key of its own for some of the things. */
export interface StallKeys {
  /** They mean only what they do here, for as long as it is open: the letters, and those beside them that would walk her. */
  readonly claimed: ReadonlySet<string>;
  readonly caps: readonly StallKey[];
}
export interface StallKey {
  /** `KeyboardEvent.code`. */
  readonly code: string;
  readonly zoneId: string;
  /** On its keycap, beside the thing while she is using the keyboard. */
  readonly label: string;
  /** The pad's X does it too, and says so. */
  readonly padX?: true;
}
/** What she last pressed, for whom there are keycaps. */
export type KeyHints = 'keys' | 'pad' | null;

export interface StallHello {
  readonly words: string;
  readonly bubble: SpeechBubble;
  /** Over the shopkeeper's head, in the frame the bubble is in. */
  readonly over: () => Readonly<Vector3>;
}

/** Said over the chip while she chooses, with a picture of what it is about, for as long as it takes to read. */
export interface StallNews {
  /** She has come, and not just turned away for a moment. */
  newVisit(): void;
  /** Words not said yet, or null. Asked every frame she is there. */
  next(): string | null;
  /** What it is about is on the stall: its picture is not only a picture. */
  readonly here: boolean;
  /** Whose words they are: the bubble's rim. */
  readonly colour: number;
  picture(): HTMLElement;
}

/** What the camera and the controls ask of whichever stall is open. */
export type OpenStallView = Pick<StallView, 'close' | 'viewZoom' | 'viewFocus' | 'looks' | 'drive' | 'hurry' | 'claimedKeys' | 'zoneOfKey' | 'zoneOfPadX' | 'isOpen'>;

export class StallView<Thing extends StallThing = StallThing> {
  private readonly spec: StallViewSpec<Thing>;
  private things: readonly Thing[] = [];
  private subjects: FramedSubject[] = [];
  private content: ContentFrame;
  private requiredContent: ContentFrame;
  private readonly thingsFocus = new Vector3();
  /** Her alone, for a view at the park's own angle: {@link viewZoom}. */
  private herContent: ContentFrame;
  private readonly herFocus = new Vector3();
  private onHer = false;
  private readonly stand = new Vector3();

  /** Player one, who looks in where nobody else is named ({@link open}). */
  private player: Player | null = null;
  /** The child looking in: whoever opened it. One at a time, first come, first served. */
  private actor: Actor | null = null;
  private readonly holder: RideHolder;
  private opened = false;
  /** The page's root: where its ✕ and words go unless the child looking in has a part of the screen of her own. */
  private page: HTMLElement | null = null;
  /** Built the first time it is wanted. */
  private closeButton: HTMLElement | null = null;

  private facing = 0;
  private facingTarget = 0;
  private restFacing = 0;
  private turnedAt: number | null = null;
  private words: HTMLElement | null = null;
  /** A keycap for each of `spec.keys`. */
  private keycaps: readonly HTMLElement[] | null = null;
  private capsAt = '';
  private readonly eye: StallCamera | null;
  /** Seconds the shopkeeper has still to talk. */
  private helloFor = 0;
  /** …with the camera close to them. */
  private closeHello = false;
  /** `elapsed` when she last left: back at once, she is not made to wait again. */
  private leftAt = -Infinity;
  /** …and when a press last cut something short. */
  private hurriedAt = -Infinity;
  private onHerBack = false;
  private showFor = SHOW_SECONDS;
  /** `elapsed` when the camera got to what she shows. */
  private seenAt: number | null = null;
  private wordsUp = false;
  private readonly newsBubble: NewsBubble | null;
  private stopListening: (() => void) | null = null;
  private cornerAt = -1;
  private cornerTakes = 0;
  /** `FrameContext.elapsed` as of the last frame: a press comes between frames. */
  private elapsed = 0;

  /** Since a visit ended by itself: `elapsed` at the last press, or null. */
  private restingFrom: number | null = null;
  private stopResting: (() => void) | null = null;

  private readonly sparkles: Mesh[] = [];
  private readonly sparkleBase: { angle: number; radius: number; rise: number }[] = [];
  private readonly sparkleRng = new Rng(0x1eec4a1);
  private readonly sparkleOrigin = new Vector3();
  private sparkleStartedAt: number | null = null;

  constructor(spec: StallViewSpec<Thing>) {
    this.spec = spec;
    this.content = this.requiredContent = this.herContent = contentFrame(spec.basis, []);
    // A look at a stall, not a ride: her line stays at her heels.
    this.holder = { holding: spec.holding, letGo: () => this.close(), companion: 'not a ride' };
    this.eye = spec.looks ? new StallCamera(spec.looks) : null;
    this.newsBubble = spec.news ? new NewsBubble(spec.news) : null;
    this.buildSparkles();
  }

  /**
   * What is on the stall, and where she stands for the shot. `height` is the
   * tallest she is framed to; `towards` is the point she looks at while she
   * chooses, or the middle of the things.
   */
  compose(things: readonly Thing[], stand: WorldPoint, height: number, towards?: WorldPoint): void {
    const { basis } = this.spec;
    this.things = things;
    this.stand.set(stand.x, stand.y, stand.z);
    // Each thing as its own box through its own matrix, eight corners that turn
    // with it: a box squared to the world is a third too big on a stall that
    // faces a corner or leans with the planet.
    this.subjects = things.map((thing) => ({
      what: thing.what,
      points: boxCorners(thing.ownBox.min, thing.ownBox.max).map((corner) =>
        new Vector3(corner.x, corner.y, corner.z).applyMatrix4(thing.root.matrixWorld),
      ),
    }));
    // Her, as the box the tallest child fills where she stands.
    this.subjects.push({
      what: 'the child',
      points: boxCorners(
        { x: stand.x - PLAYER_RADIUS, y: stand.y, z: stand.z - PLAYER_RADIUS },
        { x: stand.x + PLAYER_RADIUS, y: stand.y + height, z: stand.z + PLAYER_RADIUS },
      ),
    });
    this.requiredContent = contentFrame(basis, this.requiredSubjects);
    this.content = contentFrame(basis, this.subjects);

    this.herContent = contentFrame(basis, [
      { what: 'her', points: boxCorners({ x: stand.x - HER_REACH, y: stand.y, z: stand.z - HER_REACH }, { x: stand.x + HER_REACH, y: stand.y + height, z: stand.z + HER_REACH }) },
    ]);
    focusForFrame(basis, this.herContent, { x: stand.x, y: stand.y + height / 2, z: stand.z }, this.herFocus);

    let x = 0;
    let y = 0;
    let z = 0;
    for (const thing of things) {
      x += thing.x / things.length;
      y += thing.y / things.length;
      z += thing.z / things.length;
    }
    // Centred on the things, not on them and her: she may be cropped and they
    // may not, so tightening the shot must never push one off the far edge.
    focusForFrame(basis, this.requiredContent, { x, y, z }, this.thingsFocus);
    const at = towards ?? { x, y, z };
    this.restFacing = Math.atan2(at.x - stand.x, at.z - stand.z);
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** The child looking in, or who would be were it opened with nobody named: player one. */
  get her(): Player | null {
    return this.actor?.player ?? this.player;
  }

  /** Who is looking in, if the park has told it who plays (`null` for player one alone, and while shut). */
  get occupant(): Actor | null {
    return this.actor;
  }

  /** Whether `by` (player one where none is given) is the child looking in. */
  serves(by?: Actor | null): boolean {
    return this.opened && (by?.index ?? 0) === (this.actor?.index ?? 0);
  }

  /** Somebody else is looking in: it is not `by`'s to open. */
  takenByOther(by?: Actor | null): boolean {
    return this.opened && !this.serves(by);
  }

  /** Her part of the screen: her half with two players, the page with one. */
  private get uiRoot(): HTMLElement | null {
    return this.actor?.screen?.overlay() ?? this.page;
  }

  /** What was made for whoever looked in last is moved to where this child's things go. */
  private bringUi(): void {
    const root = this.uiRoot;
    if (!root) return;
    for (const made of [this.closeButton, this.words, ...(this.keycaps ?? [])]) if (made && made.parentElement !== root) root.append(made);
    this.cornerAt = -1;
    this.capsAt = '';
  }

  /** The ✕, one of the two ways out (Esc and the pad's B are the other). */
  mountUi(uiRoot: HTMLElement): void {
    this.page = uiRoot;
  }

  get isOpen(): boolean {
    return this.opened;
  }

  /** It has a camera of its own ({@link drive}), or null for the park's. */
  get looks(): StallCamera | null {
    return this.eye;
  }

  /** The shopkeeper is saying hello, and has the picture to themselves. */
  get greeting(): boolean {
    return this.opened && this.helloFor > 0 && this.closeHello;
  }

  /** How long the shopkeeper has been talking, seconds, or null. */
  get helloAge(): number | null {
    return this.opened && this.helloFor > 0 ? HELLO_SECONDS - this.helloFor : null;
  }

  /** What the shopkeeper is saying to her now, or null. */
  get saying(): string | null {
    if (!this.opened) return null;
    return this.helloFor > 0 ? (this.spec.hello?.words ?? null) : (this.newsBubble?.saying ?? null);
  }

  /** She has just been given something, and the picture is of that. */
  get showing(): boolean {
    return this.opened && (this.turnedAt !== null || this.eye?.look === 'given');
  }

  /** Her visit is just over, and so is what she was pressing for: it is not to be opened. */
  get resting(): boolean {
    return this.restingFrom !== null;
  }

  /** Any press of anything: straight on to the things. True if there was something to cut short, or to see out, and so the press is spent. */
  hurry(): boolean {
    if (this.showing) return true;
    if (this.greeting) this.endHello();
    else return this.elapsed < this.hurriedAt + PRESS_SECONDS;
    this.eye?.show('choose', true);
    this.hurriedAt = this.elapsed;
    return true;
  }

  /** One frame of a stall's own camera, before the camera is updated: what it looks at, or null for nothing yet. */
  drive(camera: IsoCamera, dt: number, hints: KeyHints = null): Readonly<Vector3> | null {
    this.placeKeycaps(camera, hints);
    const { hello } = this.spec;
    if (hello && this.helloFor > 0) {
      const { x, y, z } = hello.over();
      hello.bubble.anchorAt(x, y, z);
      hello.bubble.updateScreenSize(camera);
    }
    if (hello && this.newsBubble?.saying) this.newsBubble.pointAt(hello.bubble.sprite.parent, hello.over(), camera);
    return this.eye?.drive(camera, dt, this.corner(), this.wordsUp, this.newsBubble?.takes ?? 0) ?? null;
  }

  /** The keys that are the stall's own just now. */
  get claimedKeys(): ReadonlySet<string> | null {
    return this.opened ? (this.spec.keys?.claimed ?? null) : null;
  }

  zoneOfKey(code: string): InteractZone | null {
    return this.zoneOfCap(({ code: of }) => of === code);
  }

  zoneOfPadX(): InteractZone | null {
    return this.zoneOfCap(({ padX }) => padX === true);
  }

  private zoneOfCap(is: (cap: StallKey) => boolean): InteractZone | null {
    const cap = this.claimedKeys && this.spec.keys?.caps.find(is);
    return (cap && this.zones(this.actor ?? undefined).find(({ id }) => id === cap.zoneId)) || null;
  }

  /** Under each thing that has a key, once the picture is still. */
  private placeKeycaps(camera: IsoCamera, hints: KeyHints): void {
    const { keys } = this.spec;
    if (!keys || !this.uiRoot) return;
    if (!this.keycaps) {
      this.keycaps = keys.caps.map(({ label, padX }) => {
        const cap = document.createElement('div');
        cap.className = 'stall-key';
        cap.innerHTML = chipKeyHtml(label, padX ? SECOND_PAD_BUTTON_LABEL : null);
        this.uiRoot!.append(cap);
        return cap;
      });
    }
    const still = hints !== null && this.eye?.arrived === true && this.claimedKeys !== null && this.zones(this.actor ?? undefined).length > 0;
    const offered = (id: string): boolean => this.things.some(({ zoneId }) => zoneId === id);
    keys.caps.forEach(({ padX, zoneId }, i) => setDataFlag(this.keycaps![i]!, 'show', still && offered(zoneId) && (hints === 'keys' || padX) ? 'true' : 'false'));
    const { width, height } = camera.viewport;
    const at = `${width}x${height} ${this.things.length} ${camera.zoom.toFixed(4)}`;
    if (!still || at === this.capsAt) return;
    this.capsAt = at;
    keys.caps.forEach(({ zoneId }, i) => {
      const which = this.things.findIndex((thing) => thing.zoneId === zoneId);
      if (which < 0) return;
      let [left, right, foot] = [Infinity, -Infinity, -Infinity];
      for (const point of this.subjects[which]!.points) {
        const { x, y } = seenAt.copy(point).project(camera.camera);
        left = Math.min(left, x);
        right = Math.max(right, x);
        foot = Math.max(foot, -y);
      }
      this.keycaps![i]!.style.transform = `translate(${((left + right) / 4 + 0.5) * width}px, ${(foot / 2 + 0.5) * height}px) translateX(-50%)`;
    });
  }

  /** What the camera looks at. */
  get viewFocus(): Readonly<Vector3> {
    return this.onHer ? this.herFocus : this.thingsFocus;
  }

  /** Everything the shot would like, as a box on the screen. */
  get viewContent(): ContentFrame {
    return this.content;
  }

  /** The things alone: what it must hold. */
  get viewRequiredContent(): ContentFrame {
    return this.requiredContent;
  }

  get viewMargin(): number {
    return this.spec.margin;
  }

  get viewSubjects(): readonly FramedSubject[] {
    return this.subjects;
  }

  get requiredSubjects(): readonly FramedSubject[] {
    return this.subjects.slice(0, this.things.length);
  }

  /**
   * How far apart the two closest things look, in metres **on the screen**,
   * less one's tap radius. Not in the world: a metre of table's depth is much
   * less of the picture (#418).
   */
  get closestGap(): number {
    let closest = Infinity;
    for (let a = 0; a < this.things.length; a += 1) {
      for (let b = a + 1; b < this.things.length; b += 1) {
        closest = Math.min(closest, screenDistance(this.spec.basis, this.things[a]!, this.things[b]!) - this.spec.pickRadius);
      }
    }
    return closest;
  }

  /**
   * **The zoom, on the screen it is shown on**, by three demands that do not
   * all fit on a phone, in order (#418):
   *
   * 1. every thing is in the frame: she cannot choose what she cannot see;
   * 2. no two are within a finger of each other, so it is never drawn back past
   *    where the stall can be tapped;
   * 3. she is in the shot too: wanted, and the first to give.
   *
   * And while she shows what she has been given, all of her: where she is not
   * in that picture, the picture goes to her.
   */
  viewZoom(camera: ViewCamera): number {
    const { margin } = this.spec;
    const required = this.requiredContent;
    const ceiling = camera.zoomToFit(required.halfWidth, required.halfHeight, margin);
    const floor = Number.isFinite(this.closestGap) ? camera.zoomForPixelSize(this.closestGap, TAP_FINGER_PIXELS * TAP_HEADROOM) : 0;
    // About the same focus, so her being off to one side costs what it costs.
    const withHer = halfExtentsAbout(this.content, required.centreRight, required.centreUp);
    const wanted = camera.zoomToFit(withHer.halfWidth, withHer.halfHeight, margin);
    const zoom = Math.min(Math.max(wanted, floor), ceiling);
    this.onHer = this.turnedAt !== null && wanted < zoom;
    return this.onHer ? camera.zoomToFit(this.herContent.halfWidth, this.herContent.halfHeight, margin) : zoom;
  }

  /**
   * The things' zones while it is open: none while it is not, nor while the
   * picture is of the shopkeeper or of her. **For the child looking in only**:
   * another child is offered none of them.
   */
  zones(by?: Actor): InteractZone[] {
    return this.serves(by) && !this.greeting && !this.showing && this.elapsed >= this.hurriedAt + PRESS_SECONDS ? this.things.map((thing) => this.zone(thing)) : [];
  }

  /**
   * Opens it: she is held at the shot's own spot. Safe with no player attached,
   * as the checks open it to read {@link zones} back. **For `by`** (player one
   * where none is given): her body is held, her part of the screen has its ✕
   * and words, and only she is offered its things until it is closed.
   */
  open(by?: Actor): void {
    if (this.opened) return;
    this.endRest();
    this.opened = true;
    this.actor = by ?? null;
    this.bringUi();
    // Attached, not shown: a screen metres tall left in the scene is a real
    // mesh to a flight-clearance sweep, `visible` or not.
    if (this.spec.backdrop) this.spec.group.add(this.spec.backdrop);
    this.spec.onOpen?.();
    this.sayHello();
    this.listen();

    const player = this.her;
    if (!player || player.riding) return;
    // Held as a ride holds her, at rest on her feet or in her chair.
    player.beginRide(this.holder);
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    player.teleport(this.stand.x, this.stand.z);
    this.facing = this.facingTarget = this.restFacing;
    this.turnedAt = null;
    player.setRidePose(player.position.x, player.position.y, player.position.z, this.facing);
  }

  close(): void {
    if (!this.opened) return;
    this.opened = this.onHer = false;
    this.spec.backdrop?.removeFromParent();
    const player = this.her;
    if (player && player.rideHolder === this.holder) {
      player.endRide({ x: player.position.x, y: player.position.y, z: player.position.z, facing: this.facing });
    }
    this.turnedAt = null;
    this.leftAt = this.elapsed;
    this.endHello();
    this.newsBubble?.hush();
    this.stopListening?.();
    this.stopListening = null;
    this.spec.onClose?.();
    for (const cap of this.keycaps ?? []) setDataFlag(cap, 'show', 'false');
    this.say(null);
    this.actor = null;
  }

  /** The camera goes to what she is being given: `spec.looks` says what that is. */
  give(): void {
    this.endHello();
    this.eye?.show('given');
  }

  /**
   * She turns to show what she has just been given, or done, **and that is the
   * end of her visit** (Jim, 28 December 2026: *"after eating or collecting any
   * item ... the stall experience should be done, the user has to use the stall
   * again if they want more"*). `onHerBack`: the other way about. `seconds`:
   * how long she shows it.
   */
  show(onHerBack = false, seconds = SHOW_SECONDS): void {
    this.onHerBack = onHerBack;
    this.showFor = seconds;
    this.seenAt = null;
    this.turnedAt = this.elapsed;
    this.give();
  }

  /** The little "got one!" burst, at a point of the stall's own frame. */
  sparkle(at: { readonly x: number; readonly y: number; readonly z: number }): void {
    this.sparkleStartedAt = this.elapsed;
    this.sparkleOrigin.set(at.x, at.y, at.z);
    for (const base of this.sparkleBase) {
      base.angle = this.sparkleRng.range(0, Math.PI * 2);
      base.radius = this.sparkleRng.range(0.14, 0.34);
      base.rise = this.sparkleRng.range(0.3, 0.55);
    }
  }

  update(context: Pick<FrameContext, 'dt' | 'elapsed'>): void {
    this.elapsed = context.elapsed;
    if (this.restingFrom !== null && context.elapsed - this.restingFrom > QUIET_SECONDS) this.endRest();
    this.updateSparkles(context.elapsed);
    if (this.opened && this.uiRoot) this.closeButton ??= buildCloseButton(this.uiRoot, this.spec.closeLabel, () => this.close());
    // Written only when it changes (`ui/dataFlag.ts`).
    if (this.closeButton) setDataFlag(this.closeButton, 'show', this.opened ? 'true' : 'false');
    if (this.helloFor > 0) {
      this.helloFor -= context.dt;
      if (this.helloFor <= 0) {
        const close = this.closeHello;
        this.endHello();
        if (close) this.eye?.show('choose');
      }
    }
    if (this.opened) this.newsBubble?.update(context.dt, this.uiRoot, !this.greeting && this.eye?.look === 'choose', this.showing);
    const player = this.her;
    if (!this.opened || !player || player.rideHolder !== this.holder) return;
    if (this.turnedAt !== null) {
      // To the camera, wherever that has gone to stand.
      const to = this.eye?.shot ? this.eye.shot.yawDegrees * DEG : this.spec.showFacing;
      this.facingTarget = to + (this.onHerBack ? Math.PI : 0);
      if (!this.eye || this.eye.arrived) this.seenAt ??= context.elapsed;
      if (context.elapsed - this.turnedAt > this.showFor && this.seenAt !== null && context.elapsed - this.seenAt > SEEN_SECONDS) {
        this.close();
        this.rest();
        return;
      }
    }
    this.facing = turnTowards(this.facing, this.facingTarget, TURN_RATE * context.dt);
    player.setRidePose(player.position.x, player.position.y, player.position.z, this.facing);
  }

  /** A name, until she has turned back from showing it or left: at the top, where the claw machine's words are. */
  say(words: string | null): void {
    if (!this.uiRoot || (words === null && !this.words)) return;
    if (!this.words) {
      this.words = document.createElement('p');
      this.words.className = 'stall-says';
      this.uiRoot.append(this.words);
    }
    if (words !== null) this.words.textContent = words;
    this.wordsUp = words !== null;
    setDataFlag(this.words, 'show', words === null ? 'false' : 'true');
  }

  dispose(): void {
    this.endHello();
    this.endRest();
    this.stopListening?.();
    this.closeButton?.remove();
    this.words?.remove();
    this.newsBubble?.dispose();
    for (const cap of this.keycaps ?? []) cap.remove();
  }

  // -------------------------------------------------------------- internals

  /** Close to for the first time, or from where she chooses if she has only just left. */
  private sayHello(): void {
    const { hello } = this.spec;
    const newVisit = this.elapsed - this.leftAt > SAME_VISIT_SECONDS;
    this.closeHello = hello !== undefined && newVisit;
    if (newVisit) this.spec.news?.newVisit();
    this.eye?.begin(this.closeHello ? 'hello' : 'choose');
    if (!hello) return;
    this.helloFor = HELLO_SECONDS;
    hello.bubble.setText(hello.words);
  }

  private endHello(): void {
    this.helloFor = 0;
    this.closeHello = false;
    this.spec.hello?.bubble.setText(null);
  }

  /** The presses that were for what she was given are not for the stall again. */
  private rest(): void {
    this.restingFrom = this.elapsed;
    if (typeof window === 'undefined') return;
    const pressed = (): void => {
      this.restingFrom = this.elapsed;
    };
    for (const kind of PRESSES) window.addEventListener(kind, pressed, true);
    this.stopResting = () => {
      for (const kind of PRESSES) window.removeEventListener(kind, pressed, true);
    };
  }

  private endRest(): void {
    this.restingFrom = null;
    this.stopResting?.();
    this.stopResting = null;
  }

  private listen(): void {
    if (!this.eye || typeof window === 'undefined') return;
    const hurry = (): void => void this.hurry();
    window.addEventListener('pointerdown', hurry, true);
    window.addEventListener('keydown', hurry, true);
    this.stopListening = () => {
      window.removeEventListener('pointerdown', hurry, true);
      window.removeEventListener('keydown', hurry, true);
    };
  }

  /** How far the ✕ reaches in from the corner it is in, CSS pixels; 0 before there is one. */
  private corner(): number {
    if (!this.closeButton || !this.uiRoot) return 0;
    if (this.cornerAt !== this.uiRoot.clientWidth) {
      this.cornerAt = this.uiRoot.clientWidth;
      const { offsetLeft, offsetTop, offsetHeight } = this.closeButton;
      this.cornerTakes = Math.max(this.cornerAt - offsetLeft, offsetTop + offsetHeight) || 0;
    }
    return this.cornerTakes;
  }

  private zone(thing: Thing): InteractZone {
    return {
      id: thing.zoneId,
      label: thing.what,
      x: thing.x,
      y: thing.y,
      z: thing.z,
      pickRadius: this.spec.pickRadius,
      standX: thing.standX,
      standZ: thing.standZ,
      standRadius: REACH,
      verb: this.spec.verb,
      // She is held for as long as these are on offer.
      selectableWhileRiding: true,
      highlight: highlightObject(thing.root),
      ...(this.spec.atOnce ? { atOnce: true, inRow: true } : {}),
      ...(thing.pickAt ? { pickParts: [thing.pickAt] } : {}),
      // Whoever is looking in: nobody else is handed this zone (`zones`).
      everyone: true,
      actions: (by) => this.spec.actions(thing, by),
    };
  }

  private updateSparkles(elapsed: number): void {
    if (this.sparkleStartedAt === null) return;
    const t = (elapsed - this.sparkleStartedAt) / SPARKLE_SECONDS;
    if (t >= 1) {
      this.sparkleStartedAt = null;
      for (const sparkle of this.sparkles) sparkle.visible = false;
      return;
    }
    const origin = this.sparkleOrigin;
    this.sparkles.forEach((sparkle, i) => {
      const base = this.sparkleBase[i]!;
      const phase = Math.min(1, t + i * 0.06);
      const fade = Math.sin(phase * Math.PI);
      sparkle.visible = fade > 0.02;
      sparkle.position.set(origin.x + Math.cos(base.angle) * base.radius, origin.y + phase * base.rise, origin.z + Math.sin(base.angle) * base.radius);
      sparkle.scale.setScalar(0.35 + fade * 0.8);
      sparkle.rotation.y = elapsed * 3 + base.angle;
      (sparkle.material as MeshBasicMaterial).opacity = fade;
    });
  }

  private buildSparkles(): void {
    const material = notToon('spark', new MeshBasicMaterial({ color: PALETTE.markerLemon, transparent: true, opacity: 0, depthWrite: false }));
    const geometry = new OctahedronGeometry(0.06, 0);
    for (let i = 0; i < SPARKLE_COUNT; i += 1) {
      const sparkle = decal(new Mesh(geometry, material.clone()));
      sparkle.visible = false;
      sparkle.renderOrder = 5;
      this.spec.group.add(sparkle);
      this.sparkles.push(sparkle);
      this.sparkleBase.push({ angle: 0, radius: 0.24, rise: 0.4 });
    }
  }
}

/** The ✕: `.shop-close`, the same button as every other "leave this". Hidden, not removed, while the view is shut. */
function buildCloseButton(uiRoot: HTMLElement, label: string, onClose: () => void): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'keychain-view-close';
  wrap.dataset.show = 'false';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'shop-close';
  button.setAttribute('aria-label', label);
  button.textContent = '✕';
  button.addEventListener('click', () => {
    button.blur();
    onClose();
  });
  wrap.append(button);
  uiRoot.append(wrap);
  return wrap;
}
