import { CanvasTexture, Group, Object3D, Plane, Quaternion, Raycaster, Sprite, SpriteMaterial, Vector2, Vector3, type Mesh, type PerspectiveCamera } from 'three';
import type { Physics, Solid } from '../../physics/Physics';
import type { Player, RideHolder } from '../../entities/Player';
import type { IsoCamera } from '../../core/IsoCamera';
import type { FrameContext } from '../../core/types';
import { screenBasis } from '../../core/screenBasis';
import { pressAction, takenChip, type InteractZone } from '../interact';
import type { Actor, ParkPlayers } from '../players';
import { livePicture } from '../../ui/thingIcon';
import { ModelFade } from '../../art/style/modelFade';
import type { WarmVariant } from '../../boot/shaderWarmup';
import { highlightObject } from '../highlight';
import { playOpenChime, playPurchaseChime, playSurpriseChime } from '../../ui/chime';
import { createClawMachine, type ClawCapsulesModel, type ClawMachineModel } from '../../art/models/clawMachineAssets';
import { CLAW_REVEAL_OPEN_AT, CLAW_REVEAL_POINT, ClawGame, type ClawEvent } from './clawGame';
import { ClawCamera } from './clawCamera';
import { asCrowd } from '../reptileHouse/exhibitCamera';
import { ClawHud } from './clawHud';
import { clawPrize, type ClawPrize } from './clawPrize';
import {
  CLAW_CABLE_REST,
  CLAW_CAPSULE_LID_OPEN,
  CLAW_GANTRY_Y,
  CLAW_GLASS_MAX_X,
  CLAW_GLASS_MAX_Z,
  CLAW_GLASS_MIN_X,
  CLAW_GLASS_MIN_Z,
  CLAW_GLASS_TOP_Y,
  CLAW_PIT_FLOOR_Y,
  CLAW_PLAY_MAX_X,
  CLAW_PLAY_MAX_Z,
  CLAW_PLAY_MIN_X,
  CLAW_PLAY_MIN_Z,
  CLAW_PRIZE_RADIUS,
  CLAW_REST_X,
  CLAW_REST_Y,
  CLAW_REST_Z,
} from './clawMachineDimensions';
import { ARCADE_CLAW_MACHINE, ARCADE_CLAW_STAND, ARCADE_CLAW_YAW, ARCADE_FLOOR_Y, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z } from './layout';
import { iconImage, type IconName } from '../../core/icons';
import { notToon } from '../../art/style/notToon';

/**
 * **The claw machine in the arcade (#825)** — Jim, 2 December 2026: *"a claw
 * machine is a good idea, where the camera comes in and zooms in on the
 * game, and it isn't too hard to win (not like real life)"*.
 *
 * She walks up and it lights up in the rainbow (the HIGHLIGHT rule); a tap,
 * a click or E on its "Play" chip starts the game. She is held at the
 * controls ({@link Player.beginRide}, standing — the keyring rack's way), the
 * camera comes down over her shoulder to the glass (`clawCamera.ts`), and:
 *
 * - **the stick or the arrow keys / WASD steer the claw** the way they point
 *   on the screen (the CONTROL rule, through `core/screenBasis.ts`), and on a
 *   phone a press on the picture sends it to the spot under her finger;
 * - **"Drop!"** — the chip at the bottom, E, Enter or Space — sends it down;
 * - the rest is `clawGame.ts`: it grabs, carries, and nearly always wins. A
 *   won capsule comes out of the prize door, hops up and opens, and what is
 *   inside is `clawPrize.ts`'s to say. Then the camera goes home to her.
 *
 * The ✕ or Esc stops playing at any point.
 *
 * Built in the room's lazy chunk ({@link placeClawMachine} from
 * `furnishArcadeRoom`, this class from `Arcade` once the chunk is here), so
 * the park's boot pays nothing for it.
 */

// ------------------------------------------------------------ in the room

/** The claw machine as `furnishArcadeRoom` stood it: its model and its solid. */
export interface ClawMachinePlaced {
  readonly model: ClawMachineModel;
  /** The model's root, placed and turned in the room. */
  readonly placed: Group;
  readonly solid: Solid;
}

/**
 * **Stands the machine in the room, solid.** Its model at
 * `ARCADE_CLAW_MACHINE`, solid as one box round its cabinet — the contract
 * says nothing pokes out of that box at any height.
 */
export function placeClawMachine(roomRoot: Group, physics: Physics): ClawMachinePlaced {
  const model = createClawMachine();
  const placed = new Group();
  placed.name = 'arcade-claw-machine';
  placed.position.set(ARCADE_CLAW_MACHINE.x, 0, ARCADE_CLAW_MACHINE.z);
  placed.rotation.y = ARCADE_CLAW_YAW;
  placed.add(model.root);
  // Its parts move: a handle, so nothing ever freezes or batches them (`world/staticFreeze.ts`).
  for (const node of movingParts(model)) node.userData['clawMachine'] = 'moves';
  roomRoot.add(placed);
  // Solid as drawn: the cabinet, glass box and all, as one box in its own
  // frame. The claw, its rail, carriage and cable, the stick, the button and
  // the chute's flap move behind the glass, and every one of them is inside
  // this box.
  const solid = physics.solid(model.body, 'box', 'arcade claw machine');
  return { model, placed, solid };
}

function movingParts(model: ClawMachineModel): Object3D[] {
  return [model.railX, model.carriage, model.cable, model.claw, ...model.prongs.map((prong) => prong.node), ...model.joystick, model.dropButton, model.chuteFlap];
}

// ------------------------------------------------------------ the game

export const CLAW_MACHINE_ZONE = 'arcade:claw-machine';
export const CLAW_DROP_ZONE = 'arcade:claw-machine-drop';

/** How near its rest pose a moving part counts as at rest (metres, or radians for the stick): a tenth of a millimetre. */
const AT_REST = 1e-4;
/** How close to her stand spot counts as standing at the machine, metres: a step either side. */
const CLAW_STAND_RADIUS = 1.6;
/** Seconds the drop button stays pressed in. */
const BUTTON_PRESS_SECONDS = 0.2;
/** How far down it squashes, pressed (the contract's "about 0.6"). */
const BUTTON_PRESSED_SCALE = 0.6;
/** How far the joystick leans at full stick, radians. */
const JOYSTICK_LEAN = 0.45;

/** What `Arcade` hands the game: the camera, the room it is solved in, and where the screen's words go. */
export interface ClawMachineDeps {
  readonly roomRoot: Group;
  readonly physics: Physics;
  readonly camera: IsoCamera;
}

export class ClawMachine {
  readonly placed: ClawMachinePlaced;
  readonly game: ClawGame;
  readonly camera: ClawCamera;
  private readonly deps: ClawMachineDeps;
  private readonly capsules: ClawCapsulesModel;
  private readonly prizeSprite: Sprite;
  /** What the close-up must see into the case: see {@link sightMarks}. */
  private readonly sights: Object3D[];
  private hud: ClawHud | null = null;
  /** Player one, whom the room is got ready for; and whoever is at the controls while somebody plays ({@link by}). */
  private player: Player | null = null;
  /** Player one as the machine was told of her ({@link attachPlayer}). */
  private firstPlayer: Player | null = null;
  /** Every child in the park: the machine is whoever's came to it first. */
  private players: ParkPlayers | null = null;
  /**
   * **The child at the controls**, when she is not player one: the close-up is
   * through her own camera, in her own half, worked with her own controls and
   * said in her own pane. Null while player one plays (the close-up is
   * `Game`'s to apply: {@link applyCamera}) and while nobody does.
   */
  private by: Actor | null = null;
  /** Hers given back: her half's own picture and her pane. */
  private byLetsGo: (() => void) | null = null;
  /** She is at the controls: held, and the shot is hers. */
  private playing = false;
  /** The round she won has been revealed: the camera is going home, and she is let go when it gets there. */
  private finishing = false;
  /** Her pets' line, if the park has given it. */
  private companions: Object3D | null = null;
  /**
   * Her fade and her pets', kept for as long as they are hers: a fade's
   * clones are kept so their programs are (`art/style/modelFade.ts`).
   */
  private herFades: ModelFade[] | null = null;
  /** This machine's close-up has them dissolved at all. */
  private fading = false;
  /** The close-up has been got ready ({@link warmCamera}). */
  private warmed = false;
  /** The live parts have been drawn at least once ({@link drawLiveOnce}). */
  private liveDrawn = false;
  /** The live parts are shown ({@link showStill}). */
  private liveShown = true;
  /** What the prize's picture shows now. */
  private paintedGlyph: IconName | '' = '';
  /** Her dissolve's clones are standing in until drawn ({@link warmCamera}). */
  private priming = false;
  private prize: ClawPrize | null = null;
  /**
   * **The moving parts and the capsules, baked as they stand at rest** —
   * drawn in their place whenever nothing is moving ({@link standingStill}):
   * two draws for the nineteen of the gantry, claw, stick, button and prize
   * door with their inks, and the four of the capsules' instanced halves and
   * inks, which kept the arcade's room over its draw ceiling
   * (`check:render-budget`) for a machine nobody is playing. The capsules are
   * baked lying on their spots, as the game lays the pit out; after a near
   * miss leaves one on the rim the live ones are drawn until it is laid out
   * again, so the bake is made once and never rebuilt.
   */
  private readonly atRest: Object3D;
  /** Whether {@link atRest} is the one drawn. */
  private stillShown = false;
  private buttonPressed = 0;
  private readonly lean = new Vector2();
  private readonly her: { position: Vector3; facing: number; riding: boolean; group: Object3D; topHeight: number };
  private readonly raycaster = new Raycaster();
  private readonly pointerNdc = new Vector2();
  private pointerWanted = false;
  private readonly plane = new Plane();
  private readonly hit = new Vector3();
  private readonly scratch = new Vector3();
  private readonly turn = new Quaternion();
  private readonly axisX = new Vector3(1, 0, 0);
  /** "Play", round the whole machine, while she is not playing. */
  private readonly playZone: InteractZone;
  /** "Drop!", round its drop button, while she is. */
  private readonly dropZone: InteractZone;
  private readonly holder: RideHolder = {
    holding: 'the claw machine',
    letGo: () => this.stop(),
    // A game at a counter, not a ride: her line stays at her heels.
    companion: 'not a ride',
  };

  constructor(placed: ClawMachinePlaced, deps: ClawMachineDeps) {
    this.placed = placed;
    this.deps = deps;
    const model = placed.model;
    this.game = new ClawGame({ capsuleY: model.capsuleY, random: () => this.dice(), colours: model.capsuleColours });
    this.capsules = model.createCapsules(this.game.capsules.map((capsule) => capsule.colour));
    this.capsules.root.userData['clawMachine'] = 'moves';
    model.root.add(this.capsules.root);
    this.prizeSprite = prizeSprite();
    this.prizeSprite.visible = false;
    model.root.add(this.prizeSprite);
    this.sights = sightMarks(model);
    this.camera = new ClawCamera({ hall: deps.roomRoot, physics: deps.physics, camera: deps.camera, seeThrough: model.glass });
    this.her = { position: new Vector3(), facing: 0, riding: false, group: model.root, topHeight: 2 };
    this.playZone = this.buildPlayZone();
    this.dropZone = this.buildDropZone();
    this.sync();
    // Baked from the live parts as they now stand — at rest, the game just
    // made — so swapping one for the other moves nothing. Never on screen
    // together: declared for `check:coplanar`, which ignores `visible`.
    this.atRest = model.bakeRest(this.capsules.pose());
    this.atRest.userData['shownAlone'] = { set: 'claw-machine-moving-parts', member: 'at rest' };
    for (const node of this.live()) node.userData['shownAlone'] = { set: 'claw-machine-moving-parts', member: 'live' };
    model.root.add(this.atRest);
    this.drawLiveOnce();
    this.showStill(this.standingStill());
    // The prize's picture painted now, while the room is furnished, rather than on the frame it is
    // revealed: a drawing painted into a canvas, and its upload, were most of that frame (`paintPrize`).
    this.paintedGlyph = clawPrize(0).glyph;
    paintPrize(this.prizeSprite, clawPrize(0).glyph);
  }

  /**
   * **The machine's zone this frame**: "Play" round the whole machine when
   * she walks up; once she plays, "Drop!" round its big red button — the
   * chip a ride's chip is, at the bottom middle, so E, Enter, a tap and a
   * click all press it — and the rainbow on the button she is pressing, not
   * round the whole close-up.
   */
  get interactZone(): InteractZone {
    return this.playing ? this.dropZone : this.playZone;
  }

  /** She is playing — for the checks and for `Arcade`. */
  get isPlaying(): boolean {
    return this.playing;
  }

  /** The words on the screen now — for the checks. */
  get saying(): string {
    return this.hud?.saying ?? '';
  }

  /** The screen's words and the ✕, once there is a screen (headless, there is none). */
  mountUi(uiRoot: HTMLElement): void {
    if (this.hud) return;
    const hud = new ClawHud(uiRoot);
    hud.onClose(() => this.stop());
    hud.onPoint((ndcX, ndcY) => {
      this.pointerNdc.set(ndcX, ndcY);
      this.pointerWanted = true;
    });
    this.hud = hud;
  }

  /**
   * **The odds' dice**, `[0, 1)` — `Math.random`. Loaded only by
   * `check:claw-machine-browser`, which plays a near miss and then a win on
   * purpose rather than whichever the dice gave (a check that wins first time
   * four runs in five, and fails the fifth, is a flaky check).
   */
  dice: () => number = Math.random;

  attachPlayer(player: Player): void {
    this.dropFades();
    this.firstPlayer = player;
    if (!this.playing) this.player = player;
  }

  /** The park's list of players: the machine is for whichever child presses Play first. */
  attachPlayers(players: ParkPlayers | null): void {
    this.players = players;
  }

  /** `player` is at the controls now. */
  isPlayedBy(player: Player): boolean {
    return this.playing && this.player === player;
  }

  /** Her pets' line: they stand at her side, in front of the eye, so they fade with her. */
  attachCompanions(group: Object3D): void {
    this.dropFades();
    this.companions = group;
  }

  /**
   * **Her dissolve, for a warm-up** (`game/render/warmPasses.ts`): her model and her
   * pets', with every material swapped for the fade's clone while `during`
   * runs. Their programs are compiled behind the cover into the room, under
   * its lights, so the close-up's first fade links nothing on a frame she can
   * see — measured 29 ms (M4 Pro) and 72 ms (the phone stand-in, 4x CPU
   * throttle) for the first frame of a fade that had not been warmed.
   */
  herFadeVariant(): WarmVariant | null {
    const fades = this.fades();
    if (!fades) return null;
    const player = this.player;
    return {
      name: 'claw-machine-her-fade',
      roots: [...(player ? [player.group] : []), ...(this.companions ? [this.companions] : [])],
      during: (fn) => {
        const run = fades.reduceRight<() => void>((next, fade) => () => fade.during(next), fn);
        run();
      },
    };
  }

  /**
   * **Play**: hold her at the controls, facing the glass, and bring the camera
   * down. Returns whether it started.
   */
  start(by?: Actor): boolean {
    // First come, first served; and not until the last child's close-up has gone home from her half.
    if (this.playing || this.by) return false;
    const other = by && by.index > 0 ? by : null;
    const player = other ? other.player : this.firstPlayer;
    if (!player || player.riding) return false;
    if (player !== this.player) {
      // The dissolve is of whoever stands at the glass: hers and her pets'.
      this.dropFades();
      this.player = player;
    }
    this.by = other;
    const screen = this.players?.shared ? (by ?? this.players.first).screen : null;
    if (screen) {
      // Two playing: her half is her own picture while she plays (never one picture of both, which the close-up would take from the other child).
      const lens = other ? other.camera?.camera : this.deps.camera.camera;
      const letGo = lens ? screen.claimCamera({ camera: lens }) : null;
      this.hud?.moveTo(screen.overlay(), other !== null);
      this.byLetsGo = () => {
        letGo?.();
        this.hud?.moveTo(null);
      };
    }
    if (this.game.phase === 'done') this.game.reset();
    player.beginRide(this.holder);
    // Standing at the counter, not sat in a seat (`KeychainShop`'s reason).
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    // Onto her spot, square to the glass, so the shot is the same however she walked up.
    const facing = (ARCADE_CLAW_STAND.facing * Math.PI) / 180;
    player.setRidePose(ARCADE_ORIGIN_X + ARCADE_CLAW_STAND.x, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z + ARCADE_CLAW_STAND.z, facing);
    this.playing = true;
    this.finishing = false;
    this.prize = null;
    this.copyHer(player);
    this.showStill(false);
    this.camera.start(this.sights, this.cast(), this.her, this.framed());
    this.hud?.show(true);
    this.hud?.say('Move the claw, then press Drop!');
    playOpenChime();
    return true;
  }

  /** **Stop playing**: the ✕, Esc, or anything that asks for her back. She is put down on her spot. */
  stop(): void {
    const player = this.player;
    const wasPlaying = this.playing;
    this.playing = false;
    this.finishing = false;
    this.pointerWanted = false;
    this.camera.cancel();
    this.hud?.show(false);
    this.hud?.say('');
    if (player && player.rideHolder === this.holder) {
      player.endRide({ x: player.position.x, y: player.position.y, z: player.position.z, facing: player.facing });
    }
    // Player one's close-up is `Game`'s; another child's goes home through her own camera first ({@link update}).
    if (!this.by) this.letGoOfScreen();
    // Mid-round, the machine finishes the round on its own; a revealed prize is put away.
    if (wasPlaying && this.game.phase === 'done') this.putAway();
  }

  /** Her half's own picture and her pane given back, and the machine is player one's to get ready for again. */
  private letGoOfScreen(): void {
    this.byLetsGo?.();
    this.byLetsGo = null;
    const other = this.by;
    this.by = null;
    if (!other) return;
    other.camera?.clearFocusOverride();
    if (this.firstPlayer && this.player !== this.firstPlayer) {
      this.dropFades();
      this.player = this.firstPlayer;
    }
  }

  /** **Drop!** — from the chip, E, Enter or Space. */
  drop(): boolean {
    if (!this.playing || !this.game.drop()) return false;
    this.buttonPressed = BUTTON_PRESS_SECONDS;
    this.pointerWanted = false;
    this.hud?.say('');
    return true;
  }

  /** One frame. `inside` is whether she is in the arcade's room. */
  update(context: FrameContext, inside: boolean, playerInside = inside): void {
    const dt = context.dt;
    if (this.priming) this.settlePrimes();
    if (inside && !this.warmed && !this.playing && !this.by) this.warmCamera();
    if (this.playing && !playerInside) this.stop();
    if (this.playing && !this.finishing) this.steer(context);
    // Another child's close-up: through her own camera, each frame, until it is home again.
    const other = this.by;
    if (other) {
      const camera = other.camera;
      const claim = camera ? this.stepCamera(camera, dt, playerInside) : null;
      if (claim) camera?.setFocusOverride(claim);
      else camera?.clearFocusOverride();
      // With no camera of hers to bring home (a check's stand-in), it is over when she stops.
      if (!this.playing && (!camera || !this.camera.active)) this.letGoOfScreen();
    }
    for (const event of this.game.update(dt)) this.hear(event);
    this.buttonPressed = Math.max(0, this.buttonPressed - dt);
    if (this.finishing && !this.camera.active) this.finish();
    this.sync();
    this.showStill(this.standingStill());
    this.animatePrize();
  }

  /**
   * Steps the close-up and writes the camera through it, returning the focus
   * it claims — `Game.tick` folds that into its one `focusClaim`.
   */
  applyCamera(camera: IsoCamera, dt: number, inside: boolean): Readonly<Vector3> | null {
    // Another child's close-up is through her own camera ({@link update}): player one's is left alone.
    if (this.by) return null;
    return this.stepCamera(camera, dt, inside);
  }

  private stepCamera(camera: IsoCamera, dt: number, inside: boolean): Readonly<Vector3> | null {
    const player = this.player;
    if (player) this.copyHer(player);
    const claim = this.camera.apply(camera, dt, this.her, inside);
    this.fadeHer(this.camera.herShown);
    return claim;
  }

  dispose(): void {
    this.dropFades();
    this.hud?.dispose();
  }

  // ------------------------------------------------------------ private

  private buildPlayZone(): InteractZone {
    return {
      id: CLAW_MACHINE_ZONE,
      label: 'The claw machine',
      x: ARCADE_ORIGIN_X + ARCADE_CLAW_MACHINE.x,
      y: ARCADE_FLOOR_Y + 1.2,
      z: ARCADE_ORIGIN_Z + ARCADE_CLAW_MACHINE.z,
      pickRadius: 1.2,
      standX: ARCADE_ORIGIN_X + ARCADE_CLAW_STAND.x,
      standZ: ARCADE_ORIGIN_Z + ARCADE_CLAW_STAND.z,
      standRadius: CLAW_STAND_RADIUS,
      verb: 'Play',
      highlight: highlightObject(this.placed.placed),
      // The machine itself, as it stands (`ui/thingIcon.ts`).
      // One child's at a time: whoever pressed Play first.
      everyone: true,
      actions: () => (this.playing || this.by ? [] : pressAction('Play', (by) => this.start(by), 'pad', livePicture('arcade:claw', this.placed.placed, { yaw: 0.35, pitch: 0.1 }))),
    };
  }

  private buildDropZone(): InteractZone {
    return {
      ...this.buildPlayZone(),
      id: CLAW_DROP_ZONE,
      label: 'Drop the claw',
      verb: 'Drop',
      // She is held at the controls, as on a ride: this is the one thing she can press.
      selectableWhileRiding: true,
      highlight: highlightObject(this.placed.model.dropButton),
      actions: (by) => {
        // The other child, stood at it, is told plainly: it is taken.
        if (by ? by.player !== this.player : this.by !== null) return takenChip('Taken', 'pad');
        return this.playing && this.game.canDrop && !this.finishing ? pressAction('Drop!', () => this.drop(), 'down') : [];
      },
    };
  }

  /** The stick, the keys, a finger on the picture, and Space — while she aims. */
  private steer(context: FrameContext): void {
    // Her own stick and keys: player one's are the frame's.
    const input = this.by ? this.by.controls : context.input;
    if (!input) return;
    // Escape (the menu key) or B: the keyring rack's close keys, and `Game` leaves Escape to us while she plays.
    if (input.justPressed('menu') || input.justPressed('cancel')) {
      this.stop();
      return;
    }
    if (input.justPressed('jump')) this.drop();
    // "Up the screen" is the way the camera looks, flattened — the shot's
    // camera, which is not the rig's, so read off the lens itself.
    const view = this.lens().getWorldDirection(this.scratch);
    const basis = screenBasis(Math.atan2(-view.x, -view.z));
    const worldX = basis.rightX * input.moveX + basis.upX * input.moveY;
    const worldZ = basis.rightZ * input.moveX + basis.upZ * input.moveY;
    // Into the machine's own frame (turned by its yaw).
    const cos = Math.cos(ARCADE_CLAW_YAW);
    const sin = Math.sin(ARCADE_CLAW_YAW);
    const localX = worldX * cos - worldZ * sin;
    const localZ = worldX * sin + worldZ * cos;
    if (input.moveAmount > 0.05) {
      this.pointerWanted = false;
      this.game.steer(localX, localZ);
    } else {
      this.game.steer(0, 0);
    }
    this.lean.set(localX, localZ);
    if (this.pointerWanted && this.game.phase === 'aim') this.aimAtPointer();
  }

  /** The lens the close-up is seen through: the playing child's own. */
  private lens(): PerspectiveCamera {
    return (this.by?.camera ?? this.deps.camera).camera;
  }

  /** The spot under her finger, on the level the capsules lie at, into the machine's frame. */
  private aimAtPointer(): void {
    this.pointerWanted = false;
    const camera = this.lens();
    this.raycaster.setFromCamera(this.pointerNdc, camera);
    const model = this.placed.model;
    model.root.updateWorldMatrix(true, false);
    // The capsules' level, in world terms: the room is its own flat space, so up is +Y.
    this.scratch.set(0, model.capsuleY + CLAW_PRIZE_RADIUS, 0);
    model.root.localToWorld(this.scratch);
    this.plane.set(new Vector3(0, 1, 0), -this.scratch.y); // flat-ok: the arcade room is its own flat space off the sphere
    if (!this.raycaster.ray.intersectPlane(this.plane, this.hit)) return;
    model.root.worldToLocal(this.hit);
    this.game.aimAt(this.hit.x, this.hit.z);
  }

  private hear(event: ClawEvent): void {
    const hud = this.hud;
    switch (event.kind) {
      case 'grabbed':
        hud?.say('Got one!');
        break;
      case 'empty':
        hud?.say('Nothing there! Try again!');
        break;
      case 'slipped':
        hud?.say('Oh! So close!');
        break;
      case 'ready':
        // Back from a miss: the claw is home and hers again.
        hud?.say('Have another go!');
        break;
      case 'in-the-chute':
        hud?.say('It went in!');
        playPurchaseChime();
        break;
      case 'opened': {
        const prize = clawPrize(event.capsule);
        this.prize = prize;
        prize.grant();
        if (prize.glyph !== this.paintedGlyph) {
          this.paintedGlyph = prize.glyph;
          paintPrize(this.prizeSprite, prize.glyph);
        }
        hud?.say(`You won ${prize.name}!`);
        playSurpriseChime();
        break;
      }
      case 'won':
        // The reveal is over: the camera goes home, and she is let go when it gets there.
        this.finishing = true;
        this.camera.release();
        break;
      default:
        break;
    }
  }

  /** The camera is home after a win: let her go, and put the machine back for next time. */
  private finish(): void {
    this.finishing = false;
    this.stop();
    this.putAway();
  }

  private putAway(): void {
    this.game.reset();
    this.prize = null;
    this.prizeSprite.visible = false;
  }

  /**
   * The close-up got ready the first time she is in the room — under the
   * cover into it: its shot solved in the background ({@link ClawCamera.warm}),
   * and her dissolve drawn once at full strength ({@link ModelFade.prime}).
   */
  private warmCamera(): void {
    this.warmed = true;
    const stand = new Vector3(ARCADE_ORIGIN_X + ARCADE_CLAW_STAND.x, ARCADE_FLOOR_Y, ARCADE_ORIGIN_Z + ARCADE_CLAW_STAND.z);
    this.camera.warm(stand, (ARCADE_CLAW_STAND.facing * Math.PI) / 180, this.sights, this.cast(), this.framed());
    for (const fade of this.fades() ?? []) fade.prime();
    this.priming = true;
  }

  /** Her own materials back on each fade whose primed clones have now been drawn. */
  private settlePrimes(): void {
    let left = false;
    for (const fade of this.herFades ?? []) if (!fade.settlePrime()) left = true;
    this.priming = left;
  }

  /**
   * **Dissolved while the close-up is in** (`ClawCamera.herShown`), and her
   * pets with her: the eye comes down to stand where her head was, square on
   * to the glass, and they stand at her side, between it and the machine.
   * Only a fade this machine began does it end — a first-person ride hides
   * her too (`Game.ts`).
   */
  private fadeHer(shown: number): void {
    if (shown >= 1 && !this.fading) return;
    const fades = this.fades();
    if (!fades) return;
    for (const fade of fades) fade.set(shown);
    this.fading = shown < 1;
  }

  /** Her fade and her pets', made the first time they are asked for. */
  private fades(): ModelFade[] | null {
    const player = this.player;
    if (!player) return null;
    // Her own pets stand beside her: player one's line is the room's ({@link attachCompanions}), another child's her own.
    const pets = this.by ? (this.by.parade?.group ?? null) : this.companions;
    this.herFades ??= [player.group, ...(pets ? [pets] : [])].map((root) => new ModelFade(root));
    return this.herFades;
  }

  /** Her own materials back, and the fades' clones let go — she or her pets are someone else's now. */
  private dropFades(): void {
    for (const fade of this.herFades ?? []) fade.dispose();
    this.herFades = null;
    this.fading = false;
  }

  private copyHer(player: Player): void {
    this.her.position = player.position;
    this.her.facing = player.facing;
    this.her.group = player.group;
    this.her.topHeight = player.topHeight;
  }

  /**
   * What moves while she plays, and so hides nothing from the shot: the gantry, the claw, the
   * stick, the drop button, the chute's flap, the capsules, the prize — and the at-rest bake
   * that stands in for all of them. Every moving part, so that the warm-up (which sees the bake)
   * and a press (which sees the live parts) judge the shot against the same room: the stick,
   * the button and the flap were once left out, and a press read them as walls the warm-up
   * had never seen.
   */
  private cast(): Object3D[] {
    const model = this.placed.model;
    return [model.railX, model.carriage, model.cable, model.claw, ...model.joystick, model.dropButton, model.chuteFlap, this.atRest, ...this.capsules.meshes, this.prizeSprite];
  }

  /**
   * What the frame must hold besides the case: the spot a won capsule opens
   * in and its prize over it, so the reveal happens in shot, and **every
   * corner of the glass case**. All eight, not the four a straight-on view
   * would suggest: the top front corners are the nearest to the eye and
   * reach widest on screen (held to the lens, `ShotRules.contain.drawn`, for
   * the same reason). Not the prize door: it is under the
   * ledge, right in front of her knees, and holding it would put the whole of
   * her in the picture. World metres.
   */
  framed(): Vector3[] {
    const root = this.placed.model.root;
    root.updateWorldMatrix(true, false);
    const points = [new Vector3(CLAW_REVEAL_POINT.x, CLAW_REVEAL_POINT.y + 0.45, CLAW_REVEAL_POINT.z)];
    for (const x of [CLAW_GLASS_MIN_X, CLAW_GLASS_MAX_X])
      for (const y of [CLAW_PIT_FLOOR_Y, CLAW_GLASS_TOP_Y])
        for (const z of [CLAW_GLASS_MIN_Z, CLAW_GLASS_MAX_Z]) points.push(new Vector3(x, y, z));
    return points.map((point) => root.localToWorld(point));
  }

  /**
   * **Nothing is moving, and nobody is playing**: every moving part is where
   * {@link atRest} was baked — the claw home and open, the prize door shut,
   * the button out, the stick upright, every capsule on its spot. Whatever
   * phase the game is in (a won round ends with the claw home and the pit
   * laid out), and never while she plays: the close-up's shot is solved
   * against the live parts.
   */
  private standingStill(): boolean {
    const game = this.game;
    const near = (value: number, rest: number): boolean => Math.abs(value - rest) < AT_REST;
    return (
      !this.playing &&
      !this.finishing &&
      this.buttonPressed <= 0 &&
      near(game.clawX, CLAW_REST_X) &&
      near(game.clawZ, CLAW_REST_Z) &&
      near(game.clawY, CLAW_REST_Y) &&
      game.prong === 0 &&
      game.doorAngle === 0 &&
      game.capsulesHome &&
      this.placed.model.joystick.every((node) => node.rotation.x === 0 && node.rotation.z === 0)
    );
  }

  /**
   * Draws the baked parts, or the live ones: one or the other, never both —
   * except until the live ones have been drawn once ({@link drawLiveOnce}).
   */
  private showStill(still: boolean): void {
    const live = !still || !this.liveDrawn;
    if (still === this.stillShown && this.atRest.visible === still && this.liveShown === live) return;
    this.stillShown = still;
    this.liveShown = live;
    this.atRest.visible = still;
    for (const node of this.live()) node.visible = live;
  }

  /**
   * **The live parts drawn once, the first time the room is** — under the
   * cover into it, where nobody sees them drawn with the bake on top. Their
   * buffers go up to the GPU the first time they are drawn, and with the
   * bake standing in for them that was the first Play: 25 meshes uploaded on
   * the frame she pressed it (measured 7.1 ms on an M4 Pro, 26 ms under the
   * phone stand-in's 4x CPU throttle). Not culled until then, so the first
   * frame draws them wherever the camera looks; the first draw of any of
   * them flips {@link liveDrawn}, and the next frame's `showStill` puts the
   * bake back alone.
   */
  private drawLiveOnce(): void {
    const meshes: Object3D[] = [];
    for (const root of this.live()) root.traverse((node) => {
      if ((node as Mesh).isMesh) meshes.push(node);
    });
    const culled = meshes.map((mesh) => mesh.frustumCulled);
    const first = meshes[0];
    if (!first) {
      this.liveDrawn = true;
      return;
    }
    for (const mesh of meshes) mesh.frustumCulled = false;
    const before = first.onBeforeRender;
    first.onBeforeRender = (...args) => {
      first.onBeforeRender = before;
      meshes.forEach((mesh, i) => {
        mesh.frustumCulled = culled[i] ?? true;
      });
      this.liveDrawn = true;
      before.apply(first, args);
    };
  }

  /** What {@link atRest} stands in for: the moving parts, and the capsules. */
  private live(): Object3D[] {
    return [...movingParts(this.placed.model), this.capsules.root];
  }

  /** Writes the game's state onto the model's nodes. */
  private sync(): void {
    const model = this.placed.model;
    const game = this.game;
    model.railX.position.z = game.clawZ;
    model.carriage.position.x = game.clawX;
    model.carriage.position.z = game.clawZ;
    model.cable.position.x = game.clawX;
    model.cable.position.z = game.clawZ;
    model.cable.scale.y = Math.max(0.01, (CLAW_GANTRY_Y - game.clawY) / CLAW_CABLE_REST);
    model.claw.position.set(game.clawX, game.clawY, game.clawZ);
    for (const prong of model.prongs) {
      prong.node.quaternion.copy(prong.rest).multiply(this.turn.setFromAxisAngle(this.axisX, game.prong));
    }
    // The joystick leans the way she steers; the button goes in when she drops.
    const steering = this.playing && game.phase === 'aim';
    const leanX = steering ? this.lean.x : 0;
    const leanZ = steering ? this.lean.y : 0;
    // Eased, and snapped the last tenth of a millimetre: an ease alone never
    // arrives, and would rewrite the stick every frame for ever after.
    const ease = (value: number, target: number): number => (Math.abs(target - value) < AT_REST ? target : value + (target - value) * 0.3);
    for (const node of model.joystick) {
      node.rotation.x = ease(node.rotation.x, leanZ * JOYSTICK_LEAN);
      node.rotation.z = ease(node.rotation.z, -leanX * JOYSTICK_LEAN);
    }
    // Pressed by squashing it onto its base, which stays seated on the ledge (the contract).
    model.dropButton.scale.y = this.buttonPressed > 0 ? BUTTON_PRESSED_SCALE : 1;
    model.chuteFlap.rotation.x = game.doorAngle;
    for (const [i, capsule] of game.capsules.entries()) {
      // At the reveal the lid swings up on its hinge at the back, away from her.
      const opened = capsule.state === 'open' ? Math.max(0, Math.min(1, (capsule.t - CLAW_REVEAL_OPEN_AT) / 0.4)) : 0;
      const lid = (1 - (1 - opened) * (1 - opened)) * CLAW_CAPSULE_LID_OPEN;
      this.capsules.place(i, capsule.x, capsule.y, capsule.z, lid, capsule.state !== 'chute');
    }
    this.capsules.commit();
  }

  /** The prize rises out of the opened capsule, grows, and bobs. */
  private animatePrize(): void {
    const won = this.game.won;
    const sprite = this.prizeSprite;
    if (!won || won.state !== 'open' || won.t < CLAW_REVEAL_OPEN_AT || !this.prize) {
      sprite.visible = false;
      return;
    }
    const s = Math.min(1, (won.t - CLAW_REVEAL_OPEN_AT) / 0.6);
    const grow = s * s * (3 - 2 * s);
    sprite.visible = true;
    const size = 0.42 * grow;
    sprite.scale.set(size, size, size);
    sprite.position.set(won.x, won.y + 0.08 + 0.3 * grow + Math.sin(won.t * 4) * 0.02, won.z);
    sprite.material.rotation = Math.sin(won.t * 3) * 0.15;
  }
}

/**
 * **What the close-up must see, inside the case** — the shot's subjects, as
 * bare markers (`exhibitCamera`'s `boxOf` gives one a small box round its
 * spot): the claw where it waits, which must be seen outright, and the
 * corners of where it can go, at its height and down at the capsules', most
 * of which must be (a crowd). Not the glass panes: the middle of a side pane
 * is behind a corner post from most of the room, and the case the panes
 * bound is held in frame by the `contain` points anyway. Nothing drawn.
 */
function sightMarks(model: ClawMachineModel): Object3D[] {
  const mark = (name: string, x: number, y: number, z: number): Object3D => {
    const marker = new Object3D();
    marker.name = name;
    marker.position.set(x, y, z);
    model.root.add(marker);
    return marker;
  };
  const clawY = CLAW_REST_Y - 0.08;
  const pileY = model.capsuleY + CLAW_PRIZE_RADIUS;
  const corners: Object3D[] = [];
  for (const y of [clawY, pileY]) {
    for (const x of [CLAW_PLAY_MIN_X, CLAW_PLAY_MAX_X]) {
      for (const z of [CLAW_PLAY_MIN_Z, CLAW_PLAY_MAX_Z]) corners.push(mark('claw-sight-corner', x, y, z));
    }
  }
  return [mark('claw-sight-claw', CLAW_REST_X, clawY, CLAW_REST_Z), ...asCrowd(corners)];
}

/** The prize's picture: a glyph on a canvas, on a sprite that always faces her. */
function prizeSprite(): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const texture = new CanvasTexture(canvas);
  const sprite = new Sprite(notToon('picture', new SpriteMaterial({ map: texture, transparent: true, depthWrite: false })));
  sprite.name = 'claw-prize';
  sprite.renderOrder = 10;
  sprite.userData['clawMachine'] = 'moves';
  return sprite;
}

function paintPrize(sprite: Sprite, glyph: IconName): void {
  const texture = sprite.material.map;
  const canvas = texture?.image as HTMLCanvasElement | undefined;
  const ctx = canvas?.getContext('2d');
  if (!texture || !canvas || !ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // A soft glow behind it, so it shines.
  const glow = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  glow.addColorStop(0, 'rgba(255, 246, 200, 0.95)');
  glow.addColorStop(1, 'rgba(255, 246, 200, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);
  // The prize's drawing (`core/icons.ts`); once it has decoded, this paints again with it.
  const drawing = iconImage(glyph, 256, () => paintPrize(sprite, glyph));
  if (drawing) ctx.drawImage(drawing, 28, 36, 200, 200);
  texture.needsUpdate = true;
}
