import type { Camera, WebGLRenderer } from 'three';
import { renderInked } from '../core/inkPass';
import type { Engine } from '../core/Engine';
import type { ViewWarmup } from '../core/viewWarmup';
import type { PlayerControls } from '../core/input';
import { PALETTE } from '../core/palette';
import { Transition } from './Transition';
import { MiniGameOverlay } from './overlay';
import type { StallInstance } from './stalls';
import type { MiniGame, MiniGameInput, MiniGameResult, StallDefinition } from './types';

/**
 * All the host needs to run a game: its id, its curtain colour and its
 * factory. A garden booth is one of these with a place in the park; an arcade
 * cabinet is one with no booth at all ({@link MiniGameHost.openGame}).
 */
export type OpenableGame = Pick<StallDefinition, 'id' | 'accent' | 'create'>;

/**
 * The thing that runs mini-games.
 *
 * Walk up to a stall, press E (or tap it — tap-to-move walks there and fires
 * the same action on arrival) and the fairground curtain closes over the park,
 * a little self-contained world is built behind it, and the curtain opens again
 * on the game. Coming back is the same journey in reverse.
 *
 * Two decisions shape the whole design:
 *
 * **The park is frozen, not torn down.** While a game is on, `Game.tick` treats
 * the park exactly as it treats the pause menu: no player update, no world
 * update, dt of zero. Nothing is disposed and nothing moves, so coming back is
 * free and Eleri is standing precisely where she left off — which matters,
 * because the stall she walked to is right in front of her.
 *
 * **The renderer keeps running.** The loop, the input scan and the frame never
 * stop; only the park's *update* is suspended. That is what lets the wipe cross
 * from one world to the other in a single continuous frame sequence, and it is
 * why the mini-game gets the loop's real `dt` rather than the frozen park's
 * zero.
 */

/**
 * How close you have to be standing to open a stall, in metres.
 *
 * Only {@link MiniGameHost.riding}'s doc refers to it now: the press itself is
 * routed by the selection, whose own `standRadiusOf` is what the chip is drawn
 * from, so this is no longer a second opinion about who a press was meant for.
 */
export const STALL_REACH = 3.4;

type Phase =
  /** Park is running, nothing to do. */
  | 'idle'
  /** Curtain closing over the park. */
  | 'in'
  /**
   * Curtain shut, the game's own code still on its way (it is a lazy chunk —
   * every mini-game is loaded on the visit that needs it, never at boot). The
   * park stays frozen behind the closed curtain until it lands.
   */
  | 'loading'
  /** The mini-game is on screen and being updated. */
  | 'play'
  /** Curtain closing over the mini-game (which is still animating behind it). */
  | 'out'
  /** Curtain opening over the park again; the park is already live. */
  | 'back';

export interface MiniGameHostOptions {
  readonly engine: Engine;
  readonly input: PlayerControls;
  /** Where the mini-game's DOM layer is appended. The park's `#ui-root`. */
  readonly uiRoot: HTMLElement;
  readonly stalls: readonly StallInstance[];
  /** True on a phone or tablet — changes the on-screen prompts. */
  readonly touch: boolean;
  /** Called when a game closes, with what happened. */
  readonly onResult?: (result: MiniGameResult) => void;
}

export class MiniGameHost {
  readonly name = 'miniGames';

  private readonly engine: Engine;
  private readonly input: PlayerControls;
  private readonly stalls: readonly StallInstance[];
  private readonly touch: boolean;
  private readonly onResult: ((result: MiniGameResult) => void) | undefined;

  private readonly overlay: MiniGameOverlay;
  private readonly transition = new Transition();
  private readonly detachResize: () => void;

  private phase: Phase = 'idle';
  private game: MiniGame | null = null;
  private pending: { readonly definition: OpenableGame } | null = null;
  /**
   * The game being fetched for {@link pending}: started the moment the curtain
   * starts to close, so the load runs behind the wipe and usually costs nothing.
   * `null` once it has been taken, or when the visit is abandoned — a late
   * arrival for an abandoned visit sees its promise is no longer this one and
   * disposes what it built.
   */
  private loadingGame: Promise<MiniGame> | null = null;
  private loadedGame: MiniGame | null = null;
  private pendingResult: MiniGameResult | null = null;
  private gameElapsed = 0;
  private holdPrevious = false;
  private lastResultValue: MiniGameResult | null = null;
  /**
   * What the shut curtain waits for before it opens on a game — `Game`'s
   * `RevealHold` (`core/viewWarmup.ts`): the game's first frame warm, its
   * programs linked and textures up, and drawn once behind the curtain. Null
   * until the game sets it, and then the curtain opens at once as it always did.
   */
  private holdOpen: (() => Promise<void>) | null = null;
  /** True while the shut curtain waits on {@link holdOpen}: the game is built and drawn, but not yet played. */
  private revealing = false;

  constructor(options: MiniGameHostOptions) {
    this.engine = options.engine;
    this.input = options.input;
    this.stalls = options.stalls;
    this.touch = options.touch;
    this.onResult = options.onResult;

    this.overlay = new MiniGameOverlay(options.uiRoot);
    this.overlay.setHoldLabel(this.touch ? 'HOLD anywhere to go!' : 'HOLD Space to go!');
    this.transition.snap('opening');

    this.detachResize = this.engine.onResize((width, height) => {
      this.transition.setAspect(width / Math.max(1, height));
      this.game?.resize(width, height);
    });
  }

  /**
   * True while the park's update must be suspended.
   *
   * Deliberately false again the moment the park is back on screen, so the
   * world is already alive underneath the opening half of the wipe.
   */
  get frozen(): boolean {
    return this.phase === 'in' || this.phase === 'loading' || this.phase === 'play' || this.phase === 'out';
  }

  /** Sets {@link holdOpen}. Once, by `Game`. */
  setHoldOpen(hold: () => Promise<void>): void {
    this.holdOpen = hold;
  }

  /**
   * The game on screen, for a warm-up behind the shut curtain
   * (`core/viewWarmup.ts`): everything in its little world, shown yet or not —
   * the whole of it is a few metres across and all of it is drawn soon.
   */
  warm(warmup: ViewWarmup): void {
    const game = this.game;
    if (game) warmup.add(game.scene, game.camera, 'whole');
  }

  /** True while the mini-game is what the screen is showing, not the park. */
  get hidesPark(): boolean {
    return this.phase === 'play' || this.phase === 'out';
  }

  /** Her in the game that is on, for a selfie: see {@link MiniGame.selfie}. */
  get selfie(): ReturnType<NonNullable<MiniGame['selfie']>> {
    return this.phase === 'play' && !this.revealing && !this.pendingResult ? (this.game?.selfie?.() ?? null) : null;
  }

  /** True from the first frame of the entrance to the last of the return. */
  get active(): boolean {
    return this.phase !== 'idle';
  }

  /**
   * The game on screen owns the gamepad's Start and B (`MiniGame.ownsPadStartAndBack`):
   * the park must not pause on the pad's Start under it.
   */
  get ownsPadStartAndBack(): boolean {
    return this.phase !== 'idle' && this.game?.ownsPadStartAndBack === true;
  }

  /** True while the curtain covers the whole screen — for `?perf=1`'s context. */
  get curtainShut(): boolean {
    return this.phase !== 'idle' && this.transition.covered;
  }

  /** What the last visit ended with. Handy for the debug overlay and tests. */
  get lastResult(): MiniGameResult | null {
    return this.lastResultValue;
  }

  /**
   * Opens a stall by id, from anywhere.
   *
   * The park uses proximity + the interact action; this exists so a stall can
   * also be opened from a script or the browser console while testing.
   */
  open(stallId: string): boolean {
    if (this.phase !== 'idle') return false;
    const stall = this.stalls.find((candidate) => candidate.definition.id === stallId);
    if (!stall) return false;
    this.begin(stall);
    return true;
  }

  /**
   * Opens a game that has no booth in the garden — an arcade cabinet's, or a
   * developer deep link's (`/keeb-kerb`). The same curtain, warm-up and
   * result as {@link open}; only the lookup is skipped, because the caller
   * already holds the definition. False if something is already open.
   */
  openGame(definition: OpenableGame): boolean {
    if (this.phase !== 'idle') return false;
    if (this.riding?.()) return false;
    this.begin({ definition });
    return true;
  }

  /**
   * **Put the game away now** — no curtain, no result — for the "Next day"
   * button, which takes her somewhere else behind its own iris. A no-op when
   * nothing is open. The park is unfrozen from the next frame.
   */
  abandon(): void {
    if (this.phase === 'idle') return;
    this.revealing = false;
    this.game?.dispose();
    this.game = null;
    this.forgetLoad();
    this.overlay.setShown(false);
    this.overlay.clearContent();
    this.pending = null;
    this.pendingResult = null;
    this.phase = 'idle';
    this.transition.snap('opening');
  }

  /**
   * Advances the framework.
   *
   * Takes the loop's real `dt` rather than the frame context's, because the
   * context's is zeroed the moment {@link frozen} goes true — the park stopping
   * is precisely what a mini-game must not do.
   *
   * It takes *only* `dt` now. The frame context was here for `checkStalls`,
   * which polled the interact key and swept every booth for one within its own
   * reach; stalls are opened by name through {@link enter} since issue #122, so
   * there is nothing left here that needs to know where the player is standing.
   */
  update(dt: number): void {
    switch (this.phase) {
      case 'idle':
        return;

      case 'in':
        this.transition.update(dt);
        if (!this.transition.busy) this.startGame();
        return;

      case 'loading':
        if (this.loadedGame) this.startGame();
        return;

      case 'play':
        this.transition.update(dt);
        // Not played while the shut curtain waits for its first frame to be
        // warm: she has not seen it yet, and a countdown would run on unseen.
        if (this.revealing) return;
        this.updateGame(dt);
        if (this.pendingResult) this.leave();
        return;

      case 'out':
        this.transition.update(dt);
        // Keep the game animating behind the curtain: confetti still falling as
        // it closes reads far better than a freeze-frame.
        this.updateGame(dt);
        if (!this.transition.busy) this.finishLeaving();
        return;

      case 'back':
        this.transition.update(dt);
        if (!this.transition.busy) this.phase = 'idle';
        return;
    }
  }

  /**
   * Draws whatever the framework owns this frame: the mini-game's world when it
   * is the one on screen, then the curtain over the top of everything.
   *
   * `through`: a selfie's camera instead of the game's own.
   *
   * Called from `Game.render` *after* the park has (or has not) been drawn.
   */
  render(renderer: WebGLRenderer, through: Camera | null = null): void {
    if (this.phase === 'idle') return;
    if (this.hidesPark && this.game) {
      renderer.clearDepth();
      if (this.game.render && !through) this.game.render(renderer);
      else renderInked(renderer, this.game.scene, through ?? this.game.camera);
    }
    this.transition.render(renderer);
  }

  dispose(): void {
    this.game?.dispose();
    this.game = null;
    this.forgetLoad();
    this.detachResize();
    this.overlay.dispose();
    this.transition.dispose();
  }

  // -------------------------------------------------------------- internals

  /**
   * Booths that board world rides instead of opening a mini-game — Game
   * wires stall ids to the rides' `requestBoard`s. The 2D rail racer scene
   * is retired; its stall (and the Sky Cruiser's) stay as the ways in.
   */
  boardRide: ((stallId: string) => boolean) | null = null;

  /**
   * True while a world ride has hold of the player, so no stall may open.
   *
   * The proximity test below has always assumed that anybody within reach of a
   * booth is *standing* there. That is true of the train and both coasters,
   * which carry her away down a track — and false of the ferris wheel, whose
   * rider never moves: `beginRide` freezes her, the gondola is what rises, and
   * she stays on the wheel's own doormat, well inside {@link STALL_REACH}, for the whole
   * ninety seconds. So a press of E mid-ride re-entered her own booth, dropped
   * the curtain over the running ride, found no mini-game behind it and wiped
   * back out. Worse, E is one of the two keys that dismisses the end card, so
   * it happened on the ordinary way *out* of the ride.
   */
  riding: (() => boolean) | null = null;

  /**
   * Open this stall, or board the world ride behind it — the run body of the
   * booth's own chip (`minigames/stalls.ts`).
   *
   * Named rather than searched. This replaced a `checkStalls` that read
   * `justPressed('interact')` and then swept every stall for one within
   * `REACH`, which is the shape of bug GitHub issue #122 is about: a radius of
   * its own, disagreeing with the radius the chip was drawn from, racing every
   * other system doing the same thing for the same key. `Selection` has already
   * decided this booth is the selected thing before this runs.
   */
  enter(stallId: string): void {
    // Same gate {@link open} has. A chip pressed from across the park runs on
    // arrival, and she may by then have been through a stall and be walking out
    // under the opening half of the curtain — `frozen` is already false there,
    // so the selection would happily commit into a phase that is not idle.
    if (this.phase !== 'idle') return;
    if (this.riding?.()) return;
    if (this.boardRide?.(stallId)) return;
    const stall = this.stalls.find((candidate) => candidate.definition.id === stallId);
    if (stall) this.begin(stall);
  }

  private begin(stall: { readonly definition: OpenableGame }): void {
    // The sensor permission used to be asked for here, on the theory that this
    // was the last gesture before the ride began. It is asked for once on the
    // first gesture of the *session* now (`askForOrientationOnFirstGesture`),
    // because asking late and outside a gesture cached a `denied` that killed
    // the sensor for every ride afterwards.

    this.pending = stall;
    this.pendingResult = null;
    this.forgetLoad();
    const factory = stall.definition.create;
    if (factory) {
      const load = Promise.resolve().then(factory);
      this.loadingGame = load;
      load.then(
        (game) => {
          if (this.loadingGame === load) this.loadedGame = game;
          else game.dispose();
        },
        (error: unknown) => {
          if (this.loadingGame !== load) return;
          // A chunk that will not load (offline on a first visit, say): say so
          // and open the curtain back onto the park rather than holding it shut.
          console.error(`stall '${stall.definition.id}': its mini-game failed to load`, error);
          this.loadingGame = null;
          this.finishLeaving();
        },
      );
    }
    this.phase = 'in';
    this.transition.setAspect(this.engine.aspect);
    this.transition.play('closing', stall.definition.accent);
  }

  /** The curtain is shut: build the world nobody can see yet. */
  private startGame(): void {
    const stall = this.pending;
    if (!stall) {
      this.phase = 'idle';
      return;
    }

    if (!stall.definition.create) {
      // A ride-boarding stall with no mini-game behind it: boardRide should
      // have taken it in `enter`; ending up here means the wiring is
      // missing, and saying so beats a silent black curtain.
      console.warn(`stall '${stall.definition.id}' has no mini-game and no ride wiring`);
      this.finishLeaving();
      return;
    }
    const game = this.loadedGame;
    if (!game) {
      // Still on its way: hold the curtain shut until it lands.
      this.phase = 'loading';
      return;
    }
    this.loadedGame = null;
    this.loadingGame = null;
    game.init({
      renderer: this.engine.renderer,
      touch: this.touch,
      overlay: this.overlay.content,
      leave: () => this.overlay.requestQuit(),
      finish: (result) => {
        // First result wins: a game that calls finish twice (a race that ends
        // as the player also quits, say) must not fire two exits.
        if (!this.pendingResult) this.pendingResult = result;
      },
    });
    game.resize(this.engine.width, this.engine.height);

    this.game = game;
    this.gameElapsed = 0;
    this.holdPrevious = false;
    this.overlay.setShown(true);
    this.overlay.setHeld(false);
    this.overlay.setHoldVisible(game.watched !== true);
    this.phase = 'play';
    // **Shut until the game's first frame is warm** (`core/viewWarmup.ts`).
    // Opened at once, the first frame of the opening was the one that linked
    // the game's programs and uploaded its textures — 9 to 12 links, a 78–84 ms
    // frame on the shipped build — so the curtain sat still and then jumped.
    const held = this.holdOpen?.();
    if (!held) {
      this.transition.play('opening');
      return;
    }
    this.revealing = true;
    const open = (): void => {
      // Put away or replaced while it was held: nothing of this visit to open.
      if (this.game !== game || this.phase !== 'play') return;
      this.revealing = false;
      this.transition.play('opening');
    };
    held.then(open, open);
  }

  /** Drops an in-flight or landed-but-unused game load. */
  private forgetLoad(): void {
    this.loadedGame?.dispose();
    this.loadedGame = null;
    this.loadingGame = null;
  }

  private updateGame(dt: number): void {
    const game = this.game;
    if (!game) return;

    const hold = this.input.isDown('jump') || this.overlay.held;
    // The one place B means "leave": not for a game that owns the pad's B
    // (its pause menu quits instead), where a cancel the pad's B is holding is
    // the game's. The keyboard's cancel and the ✕ leave every game.
    // Escape leaves too: it is the key a child presses to get out.
    const held = game.ownsPadStartAndBack === true ? this.input.gamepadFrame?.held : undefined;
    const quit =
      (this.input.justPressed('cancel') && !held?.has('cancel')) ||
      (this.input.justPressed('menu') && !held?.has('menu')) ||
      this.overlay.takeQuitRequest();

    const input: MiniGameInput = {
      hold,
      holdPressed: hold && !this.holdPrevious,
      holdReleased: !hold && this.holdPrevious,
      quit,
      pad: this.input.gamepadFrame,
      mouse: this.input.mouseInUse,
    };
    this.holdPrevious = hold;
    this.overlay.setHeld(hold);

    this.gameElapsed += dt;
    game.update({ dt, elapsed: this.gameElapsed, input });

    // A quit the game chose to ignore still gets the player out of there.
    if (quit && !this.pendingResult && this.phase === 'play') {
      this.pendingResult = { id: game.id, outcome: 'quit', seconds: this.gameElapsed };
    }
  }

  /** Result is in: close the curtain over the game. */
  private leave(): void {
    this.phase = 'out';
    this.transition.play('closing', this.pending?.definition.accent ?? PALETTE.markerPink);
  }

  /** Curtain shut again: put the game away and reveal the park. */
  private finishLeaving(): void {
    const result = this.pendingResult;
    this.revealing = false;
    this.game?.dispose();
    this.game = null;
    this.overlay.setShown(false);
    this.overlay.clearContent();
    this.pending = null;
    this.pendingResult = null;
    this.phase = 'back';
    this.transition.play('opening');

    if (result) {
      this.lastResultValue = result;
      this.onResult?.(result);
    }
  }
}
