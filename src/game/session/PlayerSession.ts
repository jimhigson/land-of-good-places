import type { Camera, Scene } from 'three';
import type { InputSystem, ScreenPoint } from '../../core/input';
import type { IsoCamera } from '../../core/IsoCamera';
import type { FrameContext, FramePlayer, GameSystem } from '../../core/types';
import { FrameStrides } from '../../entities/frameStrides';
import { HeldBalloons } from '../../entities/HeldBalloon';
import type { NavGrid } from '../../world/NavGrid';
import { Parade } from '../../entities/parade/Parade';
import type { Player } from '../../entities/Player';
import { TapNavigator } from '../../entities/TapNavigator';
import { WornFlower } from '../../entities/WornFlower';
import type { SessionInvites } from './sessionInvites';
import { WornHat } from '../../entities/WornHat';
import { WornJetpack } from '../../entities/WornJetpack';
import { WornKeychain } from '../../entities/WornKeychain';
import type { Physics } from '../../physics/Physics';
import type { PlayerProfile } from '../../state/profile';
import type { Transitions } from '../../ui/Transitions';
import type { RouteScheduler } from '../../world/routeScheduler';
import type { Selection } from '../../world/Selection';
import { playBoundsAt } from '../../world/spaceBounds';
import { spaceAt } from '../../world/spaces';
import type { RenderView } from '../views/RenderView';
import { hintDeviceOf, type HintDevice } from '../../ui/useKey';
import type { ActorParts } from '../../world/players/ParkPlayers';
import type { CharacterStore } from '../../state/store';
import type { PlayerHands } from '../../core/input/heldStick';
import { fingersAreHers, type PlayerDevices } from './deviceSplit';
import type { SessionActions } from './SessionActions';
import { SessionScreen } from './SessionScreen';

/** How fast the right stick or the keys look about the park: this many of her picture's heights a second. */
const PEEK_SCREENS_PER_SECOND = 0.9;

/** What a session is built from: a child already standing in the park, and what is hers. */
export interface PlayerSessionParts {
  /** Which local player: 0 is player one. */
  readonly index: number;
  /** Her saved game: her store is what everything worn, carried and following her is drawn from. */
  readonly profile: PlayerProfile;
  /** Which of the machine's controls are hers. */
  readonly devices: PlayerDevices;
  readonly input: InputSystem;
  /** Her follow camera: the stick's "up the screen" is this camera's. */
  readonly camera: IsoCamera;
  /** Her, already put in the park (`World.attachPlayer`, or `attachVisitor` for a second child). */
  readonly player: Player;
  readonly physics: Physics;
  /** Where her line, her balloons and her tap marker are drawn. */
  readonly scene: Scene;
  /** The map a tapped walk is routed on: one lattice, whoever walks it. */
  readonly navGrid: NavGrid;
  readonly routes: RouteScheduler;
  /** What a tap may land on: the castle's cutaway, as her camera sees it. */
  readonly visibleCeiling: () => number;
}

/**
 * An iris over one player's own half of the screen: `Transitions.irisWipe`
 * itself, so the arguments are its own, in its order (midpoint, onOpened,
 * ready, onOpening).
 */
export type SessionWipe = Transitions['irisWipe'];

/** A session's own frame: the game's clock, and her controls, her feet and her camera's "up the screen". */
export interface SessionFrame extends FrameContext {
  dt: number;
  timeScale: number;
  elapsed: number;
  frame: number;
  readonly input: InputSystem;
  players?: readonly FramePlayer[];
}

/**
 * **One local player, and everything that is hers alone**: her controls, her
 * body, her follow camera, her saved game, what she wears and holds, the pets
 * that follow her, her tapped walks, and the picture of the park drawn for
 * her. One player has one. Two have one each, side by side on the screen.
 *
 * Not a `ParkSession` (`state/parkSession.ts`), which is the park's clock and
 * pause and is shared by everybody in it.
 *
 * **Player one's is made of what the game always had.** `Game.player`,
 * `Game.camera`, `Game.input`, `Game.parade` and the rest are this session's
 * members under their old names, so every reader that means "the player"
 * still means player one. Nothing about one player changes by there being a
 * session round her.
 *
 * She is also what the park's list of players has of her once she is seated
 * in it (`ActorParts`, `parkWalks.ts`'s `seatInPark`): her controls, camera,
 * store, line of pets, frame and screen are what a subsystem is handed as
 * its `Actor` when something is done for her.
 *
 * What is **not** here yet, and so still serves player one only, is listed
 * at the end of `HANDOFF-mp-s2-seam.md`.
 */
export class PlayerSession implements FramePlayer, ActorParts {
  readonly index: number;
  readonly profile: PlayerProfile;
  readonly devices: PlayerDevices;
  /** Her controls. */
  readonly input: InputSystem;
  /** The same, under the name the frame's list of players gives it. */
  readonly controls: InputSystem;
  readonly camera: IsoCamera;
  readonly player: Player;

  // What she wears. Each reads its anchor off `player.model` afresh when it
  // draws, so her wardrobe rebuilding the model never leaves one holding an
  // anchor that has been disposed (`WornHat.ts`).
  /** The flower in her hair (`world/Flowers.ts`). */
  readonly wornFlower: WornFlower;
  /** Her hat. It says so to her model, which a Mohican's crest cannot share a head with. */
  readonly wornHat: WornHat;
  /** Her jet pack: it puts her own backpack away, and is what her flight asks for. */
  readonly wornJetpack: WornJetpack;
  /** The keyring on her bag. */
  readonly wornKeychain: WornKeychain;
  /** The pets that follow her, along her own trail. */
  readonly parade: Parade;
  /** Her balloons, on their strings. Not one of {@link systems}: updated after everything that poses her. */
  readonly heldBalloons: HeldBalloons;
  /** Her tapped walks, through her own camera. */
  readonly tapNavigator: TapNavigator;
  /**
   * What she has selected: the one thing outlined and offered to her. Player
   * one's is put here by the game; a second player's is her own
   * ({@link actions}), and offers her only what serves every child.
   */
  selection: Selection | null = null;
  /**
   * A second child's own selection, chips, outline and use button
   * (`SessionActions.ts`). Null for player one, whose are the game's own
   * members where they always were.
   */
  actions: SessionActions | null = null;
  /** A child after player one's own scene for asking a pet to join her (`sessionInvites.ts`): hers once she is in the park's list. */
  invites: SessionInvites | null = null;
  /** A child after player one's own talk with the Space Ferris Wheel's keeper (`ferrisForTwo.ts`), the same way. */
  talk: { aim(): void; update(frame: FrameContext): void; dispose(): void } | null = null;
  /** Her own part of the screen: where her panels go, her iris, and what has her picture's camera (`SessionScreen.ts`). */
  readonly screen = new SessionScreen(this);
  /** Her picture is not on the screen: something has the whole of it. `hud/PlayerHalves.ts` says; false with one player. */
  unseen = false;
  /** The picture of the park drawn for her, once the screen has been shared out. */
  view: RenderView | null = null;
  /**
   * The iris over her own half, when she has one: null with one player, whose
   * iris is the whole screen's (`Game.transitions`), and until the halves are
   * built. Set for every session together, player one's included.
   */
  wipe: SessionWipe | null = null;
  /** Whether {@link wipe}'s iris is up. Set with it; read through {@link wiping}. */
  wipeUp: (() => boolean) | null = null;

  /** The frame as she has it: what her body, her line and what she wears are updated with. */
  readonly frame: SessionFrame;
  /**
   * What is hers and runs once a frame, in order. Player one's are registered
   * with the game's own systems, where they always ran; a second player's are
   * run by {@link updateOwn}.
   */
  readonly systems: readonly GameSystem[];
  /** A long frame cut into strides, for her. */
  readonly strides = new FrameStrides();
  /** Where her other finger is while the fly button is held (`PointerControls.onSteer`). */
  steerPoint: ScreenPoint | null = null;
  /** That finger this frame, if it came down and lifted between two frames. */
  steerFresh: ScreenPoint | null = null;
  readonly scene: Scene;

  constructor(parts: PlayerSessionParts) {
    const { player, profile, camera, input, scene } = parts;
    const { store } = profile;
    this.index = parts.index;
    this.profile = profile;
    this.devices = parts.devices;
    this.input = input;
    this.controls = input;
    this.camera = camera;
    this.player = player;
    this.scene = scene;

    this.wornFlower = new WornFlower(() => player.model.hairAnchor, store);
    this.wornHat = new WornHat(
      () => player.model,
      (worn) => player.model.setHatWorn(worn),
      store,
    );
    // So her name can sit above whatever hat she has on (`Player.labelTopHeight`).
    player.wornHat = this.wornHat;
    this.wornJetpack = new WornJetpack(() => player.model.jetpackAnchor, (worn) => player.model.setJetpackWorn(worn), store);
    // The button that flies her and the flight that is allowed ask the one object.
    player.wornJetpack = this.wornJetpack;
    this.wornKeychain = new WornKeychain(player.model.keychainAnchor, store);

    // After she was put in the park: her line follows her trail over the
    // ground the park gave her.
    this.parade = new Parade(player, parts, camera, store);
    scene.add(this.parade.group);
    // The same lattice she walks on, never a second one (#602, #605, #607).
    this.parade.setNavGrid(parts.navGrid, parts.routes);

    this.heldBalloons = new HeldBalloons(player, parts.physics, store);
    scene.add(this.heldBalloons.group);

    this.tapNavigator = new TapNavigator(player, camera, input, parts.navGrid, parts.visibleCeiling, parts.routes);
    scene.add(this.tapNavigator.group);
    // Her line keeps out of where she is about to walk (Jim, 21 Dec 2026).
    this.parade.watchWayAhead((out, reach) => this.tapNavigator.wayAhead(out, reach));

    const own: GameSystem[] = [this.wornFlower, this.wornHat, this.wornJetpack, this.wornKeychain, this.parade];
    this.systems = own;
    this.frame = { dt: 0, timeScale: 1, elapsed: 0, frame: 0, input, playerPosition: player.position, cameraForward: camera.forward };
  }

  /** Her own saved character's store: what the park spends from and gives to when something is done for her. */
  get store(): CharacterStore {
    return this.profile.store;
  }

  /** Which of her devices' buttons her hints name; none for a mouse (`ui/useKey.ts`). */
  get hint(): HintDevice {
    return hintDeviceOf(this.input, this.devices.keyboard);
  }

  private readonly ownGlass: PlayerHands = {
    keyboard: false,
    gamepad: false,
    // Her pane is laid over her picture, wherever the screen's line is.
    area: () => (this.screen.pane ?? document.documentElement).getBoundingClientRect(),
  };

  /** Her own part of the page for a finger to press and drag in, or null where the glass is not hers (`deviceSplit.ts`). */
  get fingers(): PlayerHands | null {
    return fingersAreHers(this.devices) ? this.ownGlass : null;
  }

  /** Walks her there by the paths, as a tap of hers does. False if she cannot set off. */
  walkTo(x: number, y: number, z: number): boolean {
    this.tapNavigator.navigateTo(x, y, z);
    return this.tapNavigator.isNavigating;
  }

  /** Where she is, for the frame's list of players. */
  get position(): Player['position'] {
    return this.player.position;
  }

  /** Her own half's iris is up, from its first closing to its last opening. Always false without one ({@link wipe}). */
  get wiping(): boolean {
    return this.wipeUp !== null && this.wipeUp();
  }

  /** Which space she is in (`world/spaces.ts`). */
  get space(): string {
    return spaceAt(this.player.position.x, this.player.position.z);
  }

  /** Her controls for this frame. Every player's are read one after the other, in the same order each frame. */
  readControls(): void {
    this.input.update();
    // A pet is being asked to join her: nothing she presses is for anything.
    if (this.invites?.active) this.input.swallow();
  }

  /** The game's clock for this frame, on her own frame. */
  keepTime(clock: FrameContext): void {
    this.frame.dt = clock.dt;
    this.frame.timeScale = clock.timeScale ?? 1;
    this.frame.elapsed = clock.elapsed;
    this.frame.frame = clock.frame;
  }

  /**
   * Her walk for this frame: where a held finger steers her, then her tapped
   * walk, her body and her line, cut into strides together. `realDt` is the
   * frame's real length. `steering` is false while something else has her
   * screen and a drag is not for the park.
   */
  walk(paused: boolean, covered: boolean, steering: boolean, realDt: number): void {
    if (!paused && !covered) this.tapNavigator.steer(steering ? (this.steerPoint ?? this.steerFresh) : null, realDt);
    this.steerFresh = null;
    if (!paused) this.strides.step(this.frame, this.tapNavigator, this.player, this.parade);
  }

  /**
   * Her hands on the view: the zoom, and looking about the park with the right
   * stick or the keys, which is what dragging the view does. `realDt` is the
   * frame's real length. Not `zooms` behind a camera that is not her follow
   * camera or a pause: it would move unseen, and jump when the park came back.
   */
  lookAbout(realDt: number, zooms: boolean, looks: boolean): void {
    const { input, camera } = this;
    if (zooms) camera.zoomBy(input.zoomStep(realDt));
    if (looks && (input.peekX !== 0 || input.peekY !== 0)) {
      const pixels = (this.view?.rect.height ?? 0) * PEEK_SCREENS_PER_SECOND * realDt;
      camera.lookByPixels(-input.peekX * pixels, input.peekY * pixels);
    }
  }

  /** Her follow camera, after she has moved: it may look anywhere she could walk, and no further. */
  follow(): void {
    const { player, camera } = this;
    // A pet being asked to join her has her camera: the two of them from the side.
    this.invites?.aim();
    this.talk?.aim();
    camera.setLookBounds(playBoundsAt(player.position.x, player.position.z));
    camera.update(this.frame, player.position, player.velocity, player.framePath, player.topHeight, player.flightHeight);
  }

  /** What is hers, run for a player whose systems the game does not run itself: after the world has moved. */
  updateOwn(): void {
    for (const system of this.systems) system.update(this.frame);
    this.invites?.update(this.frame);
    this.talk?.update(this.frame);
    // After her line, whose pets her use button may be for: what she has selected, her button, her chips, her outline.
    this.actions?.update(this.frame);
  }

  /** Her balloons, after everything that poses her, as the camera about to draw her sees them. */
  holdBalloons(seenBy: Camera): void {
    this.heldBalloons.group.visible = this.player.group.visible;
    this.heldBalloons.update(this.frame, seenBy);
  }

  /**
   * Everything of hers, for a player the game made a session for and nothing
   * else: player one's members are the game's own, and it disposes of them
   * as it always has.
   */
  dispose(): void {
    this.input.detach();
    this.actions?.dispose();
    this.invites?.dispose();
    this.talk?.dispose();
    for (const system of this.systems) system.dispose?.();
    this.heldBalloons.dispose();
    this.tapNavigator.dispose();
    this.scene.remove(this.parade.group, this.heldBalloons.group, this.tapNavigator.group, this.player.group);
    this.player.dispose();
  }
}
