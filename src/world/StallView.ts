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
import { Rng, turnTowards } from '../core/mathUtils';
import { decal } from '../art/style/materials';
import { notToon } from '../art/style/notToon';
import type { FrameContext } from '../core/types';
import type { Player, RideHolder } from '../entities/Player';
import { setDataFlag } from '../ui/dataFlag';
import { highlightObject } from './highlight';
import type { InteractZone, ZoneAction } from './interact';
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

/**
 * How much more than a bare fingertip the view leaves between two things.
 * `TAP_FINGER_PIXELS` is a minimum, and a shot framed exactly on it fails for a
 * rounding error. `check:keyring-view` asserts the bare rule, never this.
 */
const TAP_HEADROOM = 1.15;

/** Two fingertips and a bit: things this far apart are easy to press and big enough to enjoy. */
const ROOMY_PIXELS = 110;

/** How much taller than the things a close-up is: the ✕ above them and the chip below, on a phone on its side. */
const CLEAR_OF_BUTTONS = 1.4;

const SPARKLE_COUNT = 6;
const SPARKLE_SECONDS = 1.1;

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
}

/** The camera angle a stall is looked at from, when it is not the park's own. */
export interface StallPose {
  readonly yawDegrees: number;
  readonly pitchDegrees: number;
  readonly distance: number;
}

export interface StallViewSpec<Thing extends StallThing> {
  /** The stall: the sparkles live in it. */
  readonly group: Group;
  /** The screen's axes at the angle it is looked at from. */
  readonly basis: ScreenBasis3D;
  readonly pose?: StallPose;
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
   * **The things fill the picture while she chooses**, she at its edge or out
   * of it, and the camera draws back to have her in it while she is given one
   * ({@link StallView.drawBack}). It is never closer than `leastAcross`
   * metres, and what is `beside` them ({@link StallView.compose}) is in it
   * wherever two things `apart` metres apart are still {@link ROOMY_PIXELS}
   * apart on the screen. Omitted: she is in the shot throughout where there is room.
   */
  readonly closeUp?: { readonly leastAcross: number; readonly apart: number };
  /** Only there while the view is open: a screen behind the stall. */
  readonly backdrop?: Group;
  readonly actions: (thing: Thing) => readonly ZoneAction[];
  /** As it opens and closes, whoever asked. */
  readonly onOpen?: () => void;
  readonly onClose?: () => void;
}

/** What the camera and the controls ask of whichever stall is open. */
export type OpenStallView = Pick<StallView, 'close' | 'viewZoom' | 'viewFocus' | 'pose'>;

export class StallView<Thing extends StallThing = StallThing> {
  private readonly spec: StallViewSpec<Thing>;
  private things: readonly Thing[] = [];
  private subjects: FramedSubject[] = [];
  private content: ContentFrame;
  private requiredContent: ContentFrame;
  private readonly thingsFocus = new Vector3();
  private readonly bothFocus = new Vector3();
  private besideContent: ContentFrame;
  private readonly besideFocus = new Vector3();
  private focus = this.thingsFocus;
  private readonly stand = new Vector3();

  private player: Player | null = null;
  private readonly holder: RideHolder;
  private opened = false;
  private uiRoot: HTMLElement | null = null;
  /** Built the first time it is wanted. */
  private closeButton: HTMLElement | null = null;

  private facing = 0;
  private facingTarget = 0;
  private restFacing = 0;
  private turnedAt: number | null = null;
  private showFor = SHOW_SECONDS;
  private words: HTMLElement | null = null;
  /** See {@link drawBack}. */
  private together = false;
  /** `FrameContext.elapsed` as of the last frame: a press comes between frames. */
  private elapsed = 0;

  private readonly sparkles: Mesh[] = [];
  private readonly sparkleBase: { angle: number; radius: number; rise: number }[] = [];
  private readonly sparkleRng = new Rng(0x1eec4a1);
  private readonly sparkleOrigin = new Vector3();
  private sparkleStartedAt: number | null = null;

  constructor(spec: StallViewSpec<Thing>) {
    this.spec = spec;
    this.content = this.requiredContent = this.besideContent = contentFrame(spec.basis, []);
    // A look at a stall, not a ride: her line stays at her heels.
    this.holder = { holding: spec.holding, letGo: () => this.close(), companion: 'not a ride' };
    this.buildSparkles();
  }

  /**
   * What is on the stall, and where she stands for the shot. `height` is the
   * tallest she is framed to; `towards` is the point she looks at while she
   * chooses, or the middle of the things. `beside` is what else belongs in a
   * close-up: the shopkeeper.
   */
  compose(things: readonly Thing[], stand: WorldPoint, height: number, towards?: WorldPoint, beside: readonly WorldPoint[] = []): void {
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
    focusForFrame(basis, this.content, { x, y, z }, this.bothFocus);
    this.besideContent = contentFrame(basis, [...this.requiredSubjects, { what: 'beside', points: beside }]);
    focusForFrame(basis, this.besideContent, { x, y, z }, this.besideFocus);
    const at = towards ?? { x, y, z };
    this.restFacing = Math.atan2(at.x - stand.x, at.z - stand.z);
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** The ✕, one of the two ways out (Esc and the pad's B are the other). */
  mountUi(uiRoot: HTMLElement): void {
    this.uiRoot = uiRoot;
  }

  get isOpen(): boolean {
    return this.opened;
  }

  get pose(): StallPose | undefined {
    return this.spec.pose;
  }

  /** What the camera looks at: ask after {@link viewZoom}, which settles it. */
  get viewFocus(): Readonly<Vector3> {
    return this.focus;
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
   */
  viewZoom(camera: ViewCamera): number {
    const { margin, closeUp } = this.spec;
    const required = this.requiredContent;
    if (closeUp) {
      const fit = ({ halfWidth, halfHeight }: ContentFrame): number => camera.zoomToFit(Math.max(halfWidth, closeUp.leastAcross / 2), halfHeight * (this.together ? 1 : CLEAR_OF_BUTTONS), margin);
      if (this.together) {
        this.focus = this.bothFocus;
        return fit(this.content);
      }
      if (fit(this.besideContent) >= camera.zoomForPixelSize(closeUp.apart, ROOMY_PIXELS)) {
        this.focus = this.besideFocus;
        return fit(this.besideContent);
      }
      this.focus = this.thingsFocus;
      return fit(required);
    }
    const ceiling = camera.zoomToFit(required.halfWidth, required.halfHeight, margin);
    const floor = Number.isFinite(this.closestGap) ? camera.zoomForPixelSize(this.closestGap, TAP_FINGER_PIXELS * TAP_HEADROOM) : 0;
    // About the same focus, so her being off to one side costs what it costs.
    const withHer = halfExtentsAbout(this.content, required.centreRight, required.centreUp);
    const wanted = camera.zoomToFit(withHer.halfWidth, withHer.halfHeight, margin);
    return Math.min(Math.max(wanted, floor), ceiling);
  }

  /** The things' zones while it is open, none while it is not. */
  zones(): InteractZone[] {
    return this.opened ? this.things.map((thing) => this.zone(thing)) : [];
  }

  /**
   * Opens it: she is held at the shot's own spot. Safe with no player attached,
   * as the checks open it to read {@link zones} back.
   */
  open(): void {
    if (this.opened) return;
    this.opened = true;
    // Attached, not shown: a screen metres tall left in the scene is a real
    // mesh to a flight-clearance sweep, `visible` or not.
    if (this.spec.backdrop) this.spec.group.add(this.spec.backdrop);
    this.spec.onOpen?.();

    const player = this.player;
    if (!player || player.riding) return;
    // Held as a ride holds her, at rest on her feet or in her chair.
    player.beginRide(this.holder);
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    player.teleport(this.stand.x, this.stand.z);
    this.facing = this.facingTarget = this.restFacing;
    this.turnedAt = null;
    this.together = false;
    player.setRidePose(player.position.x, player.position.y, player.position.z, this.facing);
  }

  close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.spec.backdrop?.removeFromParent();
    const player = this.player;
    if (player && player.rideHolder === this.holder) {
      player.endRide({ x: player.position.x, y: player.position.y, z: player.position.z, facing: this.facing });
    }
    this.turnedAt = null;
    this.spec.onClose?.();
    this.say(null);
  }

  /** For a {@link StallViewSpec.closeUp} stall: she is in the shot too, until she has turned back from showing. */
  drawBack(): void {
    this.together = true;
  }

  /** She turns to show what she has just been given, then back to the stall. `onHerBack`: the other way about. `seconds`: how long she shows it. */
  show(onHerBack = false, seconds = SHOW_SECONDS): void {
    this.showFor = seconds;
    this.facingTarget = this.spec.showFacing + (onHerBack ? Math.PI : 0);
    this.turnedAt = this.elapsed;
    this.together = true;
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
    this.updateSparkles(context.elapsed);
    if (this.opened && this.uiRoot) this.closeButton ??= buildCloseButton(this.uiRoot, this.spec.closeLabel, () => this.close());
    // Written only when it changes (`ui/dataFlag.ts`).
    if (this.closeButton) setDataFlag(this.closeButton, 'show', this.opened ? 'true' : 'false');
    const player = this.player;
    if (!this.opened || !player || player.rideHolder !== this.holder) return;
    if (this.turnedAt !== null && context.elapsed - this.turnedAt > this.showFor) {
      this.facingTarget = this.restFacing;
      this.turnedAt = null;
      this.together = false;
      this.say(null);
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
    setDataFlag(this.words, 'show', words === null ? 'false' : 'true');
  }

  dispose(): void {
    this.closeButton?.remove();
    this.words?.remove();
  }

  // -------------------------------------------------------------- internals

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
      actions: () => this.spec.actions(thing),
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
