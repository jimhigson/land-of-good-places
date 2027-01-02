import type { PerspectiveCamera } from 'three';
import type { InputSystem } from '../../core/input';
import type { PlayerHands } from '../../core/input/heldStick';
import type { Screens } from '../../core/input/Screens';
import type { IsoCamera } from '../../core/IsoCamera';
import type { FrameContext } from '../../core/types';
import type { Parade } from '../../entities/parade/Parade';
import type { Player } from '../../entities/Player';
import type { CharacterStore } from '../../state/store';
import type { HintDevice } from '../../ui/useKey';

/**
 * **One child playing, as the park knows her**: the one type every subsystem
 * is handed when something is done *for* somebody (a chip pressed, a seat
 * taken, a door gone through), and the one it keeps state against.
 *
 * Player one is the default wherever none is passed (`ParkPlayers.or`), so
 * what has not been converted yet goes on serving her.
 *
 * Everything but `index` and `player` is null for a stand-in a check attaches
 * with no game round it (`World.attachPlayer(player)` alone): read them as
 * optional, and do the part that needs none of them anyway.
 */
export interface Actor {
  /** Which local player: 0 is player one. */
  readonly index: number;
  /** Her body. */
  readonly player: Player;
  /** Her own saved character: her money, her things, her pets, her Cute-o-dex. Never `gameStore` by name. */
  readonly store: CharacterStore;
  /** Her controls: what a ride steers by, what a panel's buttons are pressed with. */
  readonly controls: InputSystem | null;
  /** Her follow camera: "up the screen" for her is this one's. */
  readonly camera: IsoCamera | null;
  /** The pets that follow her. */
  readonly parade: Parade | null;
  /** The frame as she has it: the game's clock with her controls, her feet and her camera in it. What of hers is updated with. */
  readonly frame: FrameContext | null;
  /** Her part of the screen: where her panels go, her iris, and her picture's camera. */
  readonly screen: ActorScreen | null;
  /** Which of her devices' buttons her hints name; `none` for a mouse or a finger. */
  readonly hint: HintDevice | null;
  /** Her own part of the page for a finger to press and drag in, or null where the glass is not hers. */
  readonly fingers: PlayerHands | null;
  /** Walks her there by the paths, as a tap does. False if she cannot. */
  walkTo(x: number, y: number, z: number): boolean;
}

/** How a child's picture is closed and opened again round a change she must not see: `Transitions.irisWipe`'s arguments, in its order. */
export type ScreenWipe = (midpoint: () => void, onOpened?: () => void, ready?: Promise<unknown> | (() => Promise<unknown>), onOpening?: () => void) => void;

/** One camera that has a child's picture in place of her follow camera. */
export interface CameraClaim {
  /** What her picture is drawn through while the claim stands. */
  readonly camera: PerspectiveCamera;
  /**
   * The vehicle she is in (a train, a car of the wheel, the balloon's basket):
   * any object that is the same object for everybody aboard the same one.
   * **Every child in the same vehicle: one full-screen picture**, through
   * {@link outside}. In different ones each keeps her own half.
   */
  readonly vehicle?: object;
  /** The outside view of everybody aboard {@link vehicle}, for that one picture. Without one, the first child's {@link camera} is used. */
  readonly outside?: PerspectiveCamera;
  /** It is for everybody and not much is pressed in it (the fireworks): the whole screen, whoever claimed. */
  readonly whole?: boolean;
}

/**
 * **A child's own part of the screen**, for what used to take the whole of
 * it. With one player it is the whole screen; with two it is her half.
 */
export interface ActorScreen {
  /**
   * Where her panels, cards and mini-games are mounted: her own pane when the
   * screen is shared, the page's root when it is hers alone. A thing mounted
   * here is clipped to her half and is on her side of one shared picture.
   */
  overlay(): HTMLElement;
  /** Closes her own picture, calls `midpoint` behind it, and opens it again: her half's iris, or the whole screen's with one player. */
  readonly wipe: ScreenWipe;
  /** Whether her own iris is up. */
  readonly wiping: boolean;
  /**
   * Her picture is drawn through `claim.camera` until the answer is called.
   * The last claim standing has it (a photo over a ride), and each is let go
   * by its own answer, in any order.
   */
  claimCamera(claim: CameraClaim): () => void;
  /** The claim that has her picture now, or null while her follow camera does. */
  readonly claim: CameraClaim | null;
  /**
   * **A panel of hers has her controls** until the answer is called: nothing
   * in the park is selected, outlined or pressed for her meanwhile, and her
   * use and second-action buttons are the panel's. The other child plays on:
   * this stops nothing but her own chips. (Only the real pause stops both.)
   */
  takeControls(panel: ScreenPanel): () => void;
  /** Whether a panel of hers has her controls. */
  readonly controlsTaken: boolean;
  /**
   * **What moves about a panel of hers with buttons in it** from her own
   * controls (`core/input/Screens.ts`): a panel made for her is added to
   * this, never to the page's `screens`, which are player one's. Player
   * one's is the page's.
   */
  readonly buttons: Screens;
}

/** What a panel does with the buttons it has taken ({@link ActorScreen.takeControls}). All optional: a card that only waits gives none. */
export interface ScreenPanel {
  /** Her use button (E, Enter, pad Y). */
  press?(): void;
  /** Her second-action button (F, pad X). */
  second?(): void;
}
