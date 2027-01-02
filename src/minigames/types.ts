import type { KeeperFace } from '../world/KeeperFaces';
import type { Talker } from '../world/ferrisWheel/boothTalk';
import type { SelfieSubject } from '../selfie/rideSeat';
import type { Camera, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import type { GamepadFrame } from '../core/input/PlayerControls';
import type { Group } from 'three';
import type { Physics, Solid } from '../physics/Physics';
import type { Object3D } from 'three';
import type { IconThing } from '../ui/thingIcon';
import type { AnchorId } from '../world/anchors';
import type { IconName } from '../core/icons';
import type { PlayerHands } from '../core/input/heldStick';
import type { Screens } from '../core/input/Screens';
import type { CharacterStore } from '../state/store';
import type { HintDevice } from '../ui/useKey';

/**
 * The mini-game contract.
 *
 * A fairground stall in the park is a doorway into a little self-contained world
 * with its own rules, its own camera and its own look. The park does not know
 * what is behind the door and a mini-game does not know it is being played in a
 * park — everything they say to each other goes through this file.
 *
 * The whole recipe for a new stall is:
 *
 * 1. Implement {@link MiniGame} (a scene, a camera, `init` / `update` /
 *    `dispose`, and a call to `context.finish()` when it is over).
 * 2. Add a {@link StallDefinition} to `minigames/stalls.ts` naming your factory.
 *
 * That is all. The stall prop, the tap target, the enter/exit wipe, pausing the
 * park, the hold button and the touch overlay are all the framework's job.
 */

/** What the player did with the game. Handed back to the park when it closes. */
export interface MiniGameResult {
  readonly id: string;
  /** `finished` = played it to the end; `quit` = backed out early. */
  readonly outcome: 'finished' | 'quit';
  /** 1 = won. Games without placings leave this undefined. */
  readonly place?: number;
  /** How many were racing / competing, so "3rd of 4" can be shown. */
  readonly of?: number;
  /** Seconds of play. */
  readonly seconds?: number;
  /** A cheerful line the park can show. Always kind — nobody loses here. */
  readonly message?: string;
}

/**
 * Input, boiled down to what a fairground game actually needs.
 *
 * Every stall game in this park is a **one-button** game, because one button is
 * the only control scheme that works identically on a keyboard, a gamepad and a
 * six-year-old's thumb on a phone. The framework merges Space, the gamepad's A
 * button, the on-screen hold pad and a press-and-hold anywhere on the screen
 * into this single boolean.
 */
export interface MiniGameInput {
  /** True for every frame the go button is held. */
  readonly hold: boolean;
  /** True only on the frame it went down. */
  readonly holdPressed: boolean;
  /** True only on the frame it came up. */
  readonly holdReleased: boolean;
  /** The player asked to leave (Backspace, gamepad B, the ✕ on the overlay). */
  readonly quit: boolean;
  /**
   * A connected gamepad on its own, read once by the park's `InputSystem`:
   * for a game with controls of its own (Keeb-Kerb) to walk, jump and act by
   * pad without reading it a second time. Null while none is connected.
   */
  readonly pad: GamepadFrame | null;
  /** A mouse is the last thing she used, so whatever only a mouse needs should show. */
  readonly mouse: boolean;
}

export interface MiniGameFrame {
  /** Seconds since the previous frame. Real time — the park is frozen, we are not. */
  readonly dt: number;
  /** Seconds since this mini-game started. */
  readonly elapsed: number;
  readonly input: MiniGameInput;
}

export interface MiniGameContext {
  /** For anything that needs renderer capabilities. Do not render with it. */
  readonly renderer: WebGLRenderer;
  /** True on a touch device — swap "Space" for "hold anywhere" in the prompts. */
  readonly touch: boolean;
  /**
   * A DOM layer the game owns for its own HUD.
   *
   * It sits above the park's HUD and already swallows pointer events for the
   * hold control, so anything appended here must set `pointer-events: none`
   * unless it is meant to be pressed.
   */
  readonly overlay: HTMLElement;
  /** She asked to leave: the same as the ✕. */
  leave(): void;
  /** Call when the game is over. The framework wipes back to the park. */
  finish(result: MiniGameResult): void;
  /**
   * **Whose game it is**, with two players: her own saved character, for how
   * she looks in it, what she wins and her best score. Player one's
   * (`gameStore`) where none is given.
   */
  readonly store?: CharacterStore;
  /**
   * What moves about the game's own buttons from her controls
   * (`core/input/Screens.ts`): a game with buttons adds its screen to this.
   * The page's `screens`, player one's, where none is given.
   */
  readonly buttons?: Screens;
  /**
   * **Which of the machine's controls are hers**, with two players, for a
   * game that reads keys, a controller or a press for itself: hand it to
   * whatever does (`core/input/heldStick.ts`). Not given with one player.
   */
  readonly hands?: PlayerHands;
  /**
   * **Which buttons her hints name**, with two players, asked when a hint is
   * put up: her keyboard's, her controller's, or none for a mouse
   * (`minigames/hintWords.ts`). Not given with one player.
   */
  hint?(): HintDevice;
}

export interface MiniGame {
  /** Stable id, also used in the result. */
  readonly id: string;
  /** Shown on the stall sign and during the wipe. */
  readonly title: string;
  /**
   * True: the gamepad's Start and B are this game's own (Keeb-Kerb's pause
   * menu, where B quits). The host then does not quit on the pad's B, and the
   * park does not pause on its Start; the keyboard and the ✕ are unchanged.
   * Omitted: B leaves the game, as in every other.
   */
  readonly ownsPadStartAndBack?: boolean;
  /** True: a scene she only watches, so no "hold to go" pad is drawn. */
  readonly watched?: boolean;
  /** Drawn by the framework every frame while the game is on screen. */
  readonly scene: Scene;
  readonly camera: Camera;

  /**
   * Her in it, for a selfie while it goes on (`selfie/rideSeat.ts`), and the
   * camera she is seen by; null while there is none to be had. Omitted: a game
   * whose own controls she needs both hands for, or that does not show her.
   */
  selfie?(): { readonly subject: SelfieSubject; readonly camera: OrthographicCamera } | null;

  init(context: MiniGameContext): void;
  update(frame: MiniGameFrame): void;
  /**
   * The park carried on after a pause that stopped this game with it (two
   * players: {@link update} is not called meanwhile). What was pressed while it
   * stood still was for the pause: a game that hears keys or the glass itself
   * forgets it here.
   */
  carriedOn?(): void;
  /** Called once on entry and again whenever the canvas changes size. */
  resize(width: number, height: number): void;
  /** Optional: take over drawing entirely (extra passes, post effects). */
  render?(renderer: WebGLRenderer): void;
  dispose(): void;
}

/**
 * Builds a fresh instance of a mini-game — **asynchronously**, because each
 * one is its own lazy chunk, fetched on the visit that needs it and never at
 * boot (`check:boot-chunk` holds that). The host starts it as the curtain
 * begins to close, so the fetch runs behind the wipe.
 *
 * `store`: whose game it is, for one that is built round her before it is
 * started (Keeb-Kerb's stories). Player one's where none is given.
 */
export type MiniGameFactory = (store?: CharacterStore) => Promise<MiniGame>;

/** The group the park built in an anchor plot, or `null` before the park is up. */
export type LiveModels = (anchor: AnchorId) => Object3D | null;

/** A booth as built: drawn, and solid as it is drawn. */
export interface StallProp {
  readonly root: Group;
  /** Where its keeper looks. */
  readonly keeperFace?: KeeperFace;
  /** Its keeper, for a talk with her (`world/ferrisWheel/boothTalk.ts`). */
  readonly talker?: Talker;
  /** Total height in metres, sign bobble and all. */
  readonly height: number;
  /**
   * **Makes the booth solid as it is drawn** (#891), from its own meshes —
   * called by `minigames/stalls.ts` when the booth is built and again after it
   * steps aside, so its solids always follow its drawing. Owned `'booth'`.
   * Meshes, never a group: the park's static batching takes a merged mesh off
   * its parent, and a group walked afterwards would come back empty.
   */
  addSolids(physics: Physics): Solid[];
  /**
   * Stands the booth at `(x, z)`, turned to `facing`, when it is not simply
   * leant onto its own patch of the planet (`standOnSphere`, the default in
   * `minigames/stalls.ts`): the ferris kiosk stands in the wheel's own frame,
   * because it is built into the wheel (`ferrisWheel/kioskProp.ts`).
   */
  stand?(x: number, z: number, facing: number): void;
  update(elapsed: number): void;
  dispose(): void;
}

/**
 * A stall in the garden: a booth, a tap target, and the ride or game behind it.
 *
 * `title`, `glyph` and `accent` used to be painted onto a wooden board over the
 * booth, then (28 July 2026) became the stall's `InteractZone.sign`. Since the
 * family's ruling of 10 August 2026 the sign card is gone too: the action chip
 * is the only thing shown over the booth, and for a *ride* the family's follow-up
 * (11 August) is that its **name is call to action enough** — "Dodgems!",
 * "Water Fight!", "Space Ferris Wheel" all say what they are without a
 * manufactured verb. So `title` is what the chip shows. The booth's own name
 * board is `world/ticketBooth/booths.ts`'s.
 */
export interface StallDefinition {
  readonly id: string;
  /** The stall's name — and, since it names an obvious-purpose ride, its chip. */
  readonly title: string;
  /**
   * The emoji the chip falls back to where no picture can be drawn (no
   * WebGL). Everywhere else the chip shows {@link thing}.
   */
  readonly glyph: IconName;
  /**
   * **What the chip is a picture of**: the ride's own car, or what the stall
   * gives her — drawn from its real model (`ui/thingIcon.ts`; Jim, 21 Dec
   * 2026: *"all the stalls also do this"*). Asked each time the chip is built,
   * with the park's own groups to hand for a ride too big to build twice.
   */
  readonly thing: (live: LiveModels) => IconThing | null;
  /** What its chip says, where the title is a place's name and not an invitation. Omitted: the title. */
  readonly chip?: string;
  /** Metres over the ground its chip hangs, for a building whose door must stay in sight. Omitted: the usual height. */
  readonly chipLift?: number;
  /** Awning stripe + trim colour. From PALETTE. */
  readonly accent: number;
  /** The other stripe. From PALETTE. */
  readonly stripe: number;
  /** Centre of the booth on the ground plane, [x, z]. */
  readonly position: readonly [number, number];
  /** Yaw in radians the counter faces. 0 looks down +Z. */
  readonly facing: number;
  /** Builds a fresh instance of the game. Called on every visit. */
  /**
   * Builds the mini-game behind this stall. Absent for booths that board a
   * world ride instead (the Sky Cruiser, the Rail Race) — those are taken
   * by MiniGameHost.boardRide before a game would be built.
   */
  readonly create?: MiniGameFactory;
  /**
   * True if what is behind this door is a **first-person ride** — something
   * driven by `core/RideCamera`.
   *
   * The framework needs to know one thing and one thing only: iOS will not hand
   * over the motion sensors except from inside a user gesture, and the *only*
   * gesture in the whole sequence is the interact press that opens the stall.
   * By the time `init()` runs the curtain has already closed, which is a frame
   * or two later and a lifetime too late.
   *
   * So the flag is here rather than the prompt being fired for every stall: a
   * six-year-old opening the dodgems should not be asked about motion sensors
   * for a game that has no use for them.
   */
  readonly firstPerson?: boolean;
  /**
   * Builds this stall's booth: a ride's ticket booth (`world/ticketBooth/prop.ts`),
   * or the kiosk built into the ferris wheel (`ferrisWheel/kioskProp.ts`).
   * Absent for the Spooky House, a house of its own.
   */
  readonly prop?: () => StallProp;
}
