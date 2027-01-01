import { Group, PerspectiveCamera, Vector3, type Object3D } from 'three';
import type { ClothesChoice } from '../state';
import type { CompanionSeat, Player, RideHolder } from '../entities/Player';
import type { ActorScreen } from '../world/players';
import { CharacterCreation, type WardrobeOwner } from './CharacterCreation';
import { PreviewStage } from './characterCreationPreview';
import { COMPANION_SIDE } from './StepOut';

/** Where she is dressed, and how far the camera may stand back from her. */
export interface DressingSpot {
  /** Where she stands, in world metres. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The way she faces — out at the camera. `Player.facing`'s convention: 0 is +Z. */
  readonly facing: number;
  /** The furthest the camera may stand in front of her: the room's wall. */
  readonly reach: number;
  /** Where she is once she has walked out of it: clear floor in front (`StepOut.ts`). */
  readonly out: { readonly x: number; readonly z: number };
}

/** What {@link DressUpScene} is given. */
export interface DressUpOptions {
  /** Where the buttons go: the game's UI layer. */
  readonly uiRoot: HTMLElement;
  /**
   * Her own part of a shared screen, with two players; not given with one.
   * Given, the buttons go in her pane and {@link DressUpScene.camera} has her
   * picture through her own screen's claim for as long as she is dressed
   * ({@link DressUpScene.inHerHalf}): the caller sweeps nothing, and the other
   * child is drawn and plays on. It took the whole screen (watched, 1 Jan 2027).
   */
  readonly screen?: ActorScreen | null;
  /** A child who is not player one: her own saved character and her own buttons (`CharacterCreation`'s `hers`). */
  readonly hers?: WardrobeOwner;
  /** What she is stood in: the scene the park is drawn from. */
  readonly world: Object3D;
  readonly player: Player;
  readonly spot: DressingSpot;
  /** "All done!" (or Escape, or anything that lets her go): what she chose. `taken`: something else wants her now. */
  onDone(choice: ClothesChoice, taken: boolean): void;
}

/**
 * The camera's lens while she is dressed, in degrees. The park's own is 50; a
 * little longer flattens her face less this close, and the room still has
 * space for the whole of her on a laptop. Held upright, a phone wants more of
 * the room than there is, and the lens opens to fit (`PreviewWindow.maxReach`).
 */
const DRESSING_LENS = 40;

/**
 * How far she rocks while she is dressed, in radians — about 9°, against the
 * creator's plinth's 31°. Enough that she is alive; stood in a wardrobe rather
 * than turning on a plinth, a bigger swing reads as fidgeting.
 */
const DRESSING_ROCK = 0.16;

/**
 * The least of the screen's height she is framed in, above the tray. Only a
 * window too short for the tray ever reaches it; anything taller frames her
 * wholly above the buttons (GAME_DESIGN.md's PLAYER RULE: no button covers
 * her). At 0.4 a phone on its side, on a tab with two rows, had the buttons
 * over her shoes.
 */
const LEAST_SHARE = 0.2;

/**
 * **Dressing her, with the camera** — Jim, 21 Dec 2026: *"the choosing outfits
 * should be less dialog-based and the camera should sweep into the player
 * standing in their wardrobe looking out to the camera, with the buttons for
 * choosing clothes etc shown overlaid at the bottom. Once we're happy, this
 * may later become the main character creation screen. The camera should also
 * move to show shoes, hat, etc as those items are chosen"*.
 *
 * She stands at a spot in the world, facing out, and the park's own camera
 * frames her there. The buttons are the character creator's own
 * (`CharacterCreation` with a `stage`: GAME_DESIGN.md's PREVIEW RULE, the same
 * component with fewer choices), in a tray along the bottom with no backdrop.
 * Every pick is shown on her at once, and the framing follows what was picked
 * — her head for a hat, her feet for shoes, all of her for "Me" — because the
 * framing *is* the creator's (`PreviewStage.aimCamera`), now pointed at a
 * camera in the room. It frames her in the part of the screen above the tray
 * whichever way up the phone is, and keeps the camera inside the room.
 *
 * **What it is, and what it leaves to its caller.** It stands her where she
 * is dressed and holds her there (`Player.beginRide`, as the keychain rack's
 * picker does: a menu, not a walk), draws her as the stage while she chooses —
 * the stage is what changes on every tap, so nothing is written to the save
 * until she is done — and keeps {@link camera} framed. Sweeping the view
 * in and out, and putting the clothes on her for real, are the caller's
 * (`Game.openWardrobe`); nothing here knows it is a wardrobe, so the next
 * place that dresses her — the creator itself, one day — is a different spot
 * and the same class.
 */
export class DressUpScene {
  /** What she is drawn through while she is dressed: framed every frame by {@link update}. */
  readonly camera = new PerspectiveCamera(DRESSING_LENS, 1, 0.1, 400);

  private readonly anchor = new Group();
  private readonly stage = new PreviewStage({ plinth: false, rock: DRESSING_ROCK });
  private readonly creation: CharacterCreation;
  private readonly holder: RideHolder;
  private released = false;
  private taken = false;
  private disposed = false;
  /** Where the buttons are: the page, or her own pane of a shared screen. */
  private readonly within: HTMLElement;
  /** Gives her picture back, while this has it through her own screen (two players). */
  private letGoCamera: (() => void) | null = null;

  private readonly options: DressUpOptions;

  constructor(options: DressUpOptions) {
    this.options = options;
    const { player, spot } = options;
    this.anchor.name = 'dressUp';
    this.anchor.position.set(spot.x, spot.y, spot.z);
    this.anchor.rotation.y = spot.facing;
    this.anchor.add(this.stage.group);
    options.world.add(this.anchor);

    // Held, like the keychain rack's picker holds her: not walking, and the
    // park's buttons, the joystick and the menu put away while she chooses
    // (`Game.uiOwnsTheScreen` reads `riding`). Anything that must have her
    // back (`Player.letGo`: `check:exits`) lets go through "All done!".
    this.holder = {
      holding: 'her wardrobe',
      letGo: () => {
        this.taken = true;
        this.finish();
      },
      companion: { beside: (seat) => this.companionSeat(seat) },
    };
    player.beginRide(this.holder);
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    player.setRidePose(spot.x, spot.y, spot.z, spot.facing);
    // The stage is her while she chooses: it is what every tap rebuilds. Her
    // name is taken off her for the while, not hidden: `Player.update` and the
    // label manager set its visibility afresh every frame, and a pill sized
    // for her own camera fills the top of this close one.
    player.model.root.visible = false;
    player.label.sprite.removeFromParent();

    this.within = options.screen ? options.screen.overlay() : options.uiRoot;
    if (options.screen) this.letGoCamera = options.screen.claimCamera({ camera: this.camera });
    this.creation = new CharacterCreation(this.within, {
      mode: 'wardrobe',
      stage: this.stage,
      ...(options.hers ? { hers: options.hers } : {}),
      onComplete: (choice) => options.onDone(choice, this.taken),
    });
  }

  /**
   * One frame: her on the stage, and the camera on her, above the tray. Off
   * the loop's real delta, not the park's.
   */
  update(dt: number): void {
    if (this.disposed) return;
    this.stage.tick(dt);
    // The picture's own size: her half, when it is in one.
    const width = Math.max(1, this.letGoCamera ? this.within.clientWidth : window.innerWidth);
    const height = Math.max(1, this.letGoCamera ? this.within.clientHeight : window.innerHeight);
    const aspect = width / height;
    if (this.camera.aspect !== aspect) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    const share = Math.min(1, Math.max(LEAST_SHARE, 1 - this.creation.trayHeight / height));
    this.stage.aimCamera(this.camera, dt, { share, fov: DRESSING_LENS, maxReach: this.options.spot.reach });
    if (!this.released) {
      const { spot, player } = this.options;
      player.setRidePose(spot.x, spot.y, spot.z, spot.facing);
    }
  }

  /** Her front pet's place beside her — {@link COMPANION_SIDE}. */
  private companionSeat(seat: CompanionSeat): boolean {
    if (this.released) return false;
    this.anchor.updateMatrixWorld();
    this.anchor.localToWorld(_side.set(COMPANION_SIDE, 0, 0));
    seat.x = _side.x;
    seat.y = _side.y;
    seat.z = _side.z;
    seat.facing = this.options.spot.facing;
    this.anchor.getWorldQuaternion(seat.turn);
    return true;
  }

  /** True when her picture is this one's through her own screen ({@link DressUpOptions.screen}): nothing is swept in or out. */
  get inHerHalf(): boolean {
    return this.options.screen != null;
  }

  /** "All done!", from a key: Escape, or a pad's B. */
  finish(): void {
    this.creation.finish();
  }

  /**
   * Gives her back in front of it, facing out, drawn as herself again. The
   * caller puts the chosen clothes on her after this — `Game.applyClothes`
   * will not change a model a ride still has.
   */
  release(): void {
    if (this.released) return;
    this.released = true;
    const { player, spot } = this.options;
    player.model.root.visible = true;
    player.group.add(player.label.sprite);
    if (player.rideHolder === this.holder) {
      player.endRide({ ...spot.out, y: spot.y, facing: spot.facing });
    }
  }

  /** Takes the stage out of the world. The buttons close themselves on "All done!". */
  dispose(): void {
    if (this.disposed) return;
    this.release();
    this.disposed = true;
    this.letGoCamera?.();
    this.letGoCamera = null;
    this.stage.dispose();
    this.anchor.removeFromParent();
  }
}

const _side = /* @__PURE__ */ new Vector3();
