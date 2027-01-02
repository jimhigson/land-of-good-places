import { Vector3 } from 'three';
import type { MiniGame, MiniGameContext, MiniGameFrame } from '../types';
import {
  KEEB_KERB_ID,
  KEEB_KERB_LEVEL_COUNT,
  KEEB_KERB_TITLE,
  clampKeebKerbLevel,
  type KeebKerbOptions,
} from './api';
import { createControls, type KeebControls } from './controls';
import { KeebHud } from './hud';
import { ABILITY } from './abilities';
import { LEVELS } from './levels';
import { STEP, createSim, stepSim, type KeebInput, type Sim } from './sim';
import type { KeebKerbAsset } from './glbAsset';
import { loadKeebKerbAsset, TUNING } from './gameKit';
import { KeebView } from './view';
import { crossed, KEEB_MAX_FRAME } from './phaseClock';

/**
 * **The Adventures of Keeb-Kerb** — a floaty side-on platformer behind the
 * arcade's first cabinet (issue #791).
 *
 * Keeb-Kerb walks, jumps, puffs up to float (press jump again in the air, as
 * often as you like), inhales the gentle Mumbles and Flutters, and spits them
 * out as a star that pops the others and breaks star blocks. Each level ends
 * at a rainbow arch. Nothing can go wrong: an enemy only bumps her, a pit only
 * bubbles her back to the last flag, and the arch can be floated into from
 * above.
 *
 * **Why three.js and not a 2D canvas**: every mini-game here is a three.js
 * scene the framework draws, behind a curtain that warms the scene's programs
 * before it opens (`core/viewWarmup.ts`). A 2D canvas would be a texture
 * re-uploaded every frame and outside that warm-up; a scene is what the host
 * already knows how to draw, warm and measure, and toon-shaded primitives are
 * the park's own look.
 *
 * The level is simulated in `sim.ts` at a fixed 120 steps a second, with no
 * three.js in it, so the checks can play it in Node. This file runs the
 * phases between levels and keeps the park's contract (`api.ts`): it reports
 * progress and completion, and saves and awards nothing itself.
 */

type Phase = 'title' | 'play' | 'clear' | 'finale';

const MAX_FRAME = KEEB_MAX_FRAME;
/** Seconds after a level's arch before the "Hooray!" card. */
const CLEAR_PAUSE = TUNING.clearPause;
/** Seconds a card stays up before a press may answer it, from when it appears: a mashed jump does not skip it. */
const CARD_LOCKOUT = TUNING.cardLockout;
const FINALE_LOCKOUT = TUNING.finaleLockout;

/** What a check can read, in a dev build only. Never part of the park's contract. */
export interface KeebKerbDebug {
  readonly phase: Phase;
  readonly levelIndex: number;
  readonly sim: Sim | null;
  readonly reached: number;
  readonly progressCalls: readonly number[];
  readonly completeCalls: number;
  /** Seconds in the current phase, as the game counts them. */
  readonly phaseTime: number;
  /** Presses a card has thrown away because they came before it could be answered. */
  readonly cardPressesIgnored: number;
  /** Seconds into the phase the card came up, by the game's clock; null until it has. */
  readonly cardShownAt: number | null;
  /** The pad's Start has paused the game. */
  readonly paused: boolean;
  /** Where Keeb-Kerb's feet are on screen, 0..1 from the top left: for close-up screenshots. */
  heroOnScreen(): { readonly x: number; readonly y: number };
  /** The view, for a harness that wants to pose or inspect the hero directly. */
  readonly view: KeebView;
}

/** How far above her feet, in screen heights, a held mouse means "up here". */
const MOUSE_ABOVE = 0.18;
const FEET = new Vector3();

class KeebKerb implements MiniGame {
  readonly id = KEEB_KERB_ID;
  readonly title = KEEB_KERB_TITLE;
  /** The pad's Start pauses and its B quits from the pause menu, never from play. */
  readonly ownsPadStartAndBack = true;
  readonly view: KeebView;
  readonly scene: KeebView['scene'];
  readonly camera: KeebView['camera'];

  private readonly options: KeebKerbOptions;
  private context: MiniGameContext | null = null;
  private controls: KeebControls | null = null;
  private hud: KeebHud | null = null;

  private phase: Phase = 'title';
  private levelIndex = 0;
  /** The furthest level open, as the park told us and as she has got since. */
  private reached: number;
  private finishedBefore: boolean;
  private sim: Sim | null = null;
  private accumulator = 0;
  private phaseTime = 0;
  /** The phase's clock before this frame: what {@link crossed} compares with, never `phaseTime - dt` (#855). */
  private phaseBefore = 0;
  private cardPressesIgnored = 0;
  /** The pad's Start paused the game: nothing moves until A or Start, and B quits. */
  private paused = false;
  /** She is using a mouse. */
  private mouse = false;
  /** Two players, and hers is a controller: what she is told names its buttons. Never with one player. */
  private padWords = false;
  /** Seconds into the phase the clear or finale card came up; null until it has. */
  private cardShownAt: number | null = null;
  private completed = false;
  private readonly progressCalls: number[] = [];
  private completeCalls = 0;
  private finaleBursts = 0;
  private fallsThisLevel = 0;
  /** Times the "press down to swallow" tip has been shown this visit. */
  private swallowTips = 0;

  constructor(options: KeebKerbOptions, hero: KeebKerbAsset) {
    this.view = new KeebView(LEVELS, hero);
    this.scene = this.view.scene;
    this.camera = this.view.camera;
    this.options = options;
    this.reached = clampKeebKerbLevel(options.reachedLevel);
    this.finishedBefore = options.finished;
    if (this.finishedBefore) this.reached = KEEB_KERB_LEVEL_COUNT - 1;
    this.levelIndex = this.reached;
  }

  init(context: MiniGameContext): void {
    this.context = context;
    this.controls = createControls(context.touch, context.hands);
    // With two players her hint line names her own device's buttons, and a mouse player's names none.
    this.padWords = context.hint?.() === 'gamepad';
    this.mouse = context.hint?.() === 'none' && !context.touch;
    this.hud = new KeebHud(context.overlay, this.controls, context.touch, this.padWords);
    if (this.options.startLevel !== undefined) {
      this.startLevel(clampKeebKerbLevel(this.options.startLevel));
    } else {
      this.showTitle();
    }
    if (import.meta.env.DEV) {
      // A window a check can read through. Dev builds only.
      const game = this;
      (globalThis as { __keebKerb?: KeebKerbDebug }).__keebKerb = {
        get phase() {
          return game.phase;
        },
        get levelIndex() {
          return game.levelIndex;
        },
        get sim() {
          return game.sim;
        },
        get view() {
          return game.view;
        },
        heroOnScreen() {
          const at = game.view.hero.root.position.clone().project(game.view.camera);
          return { x: (at.x + 1) / 2, y: (1 - at.y) / 2 };
        },
        get reached() {
          return game.reached;
        },
        get progressCalls() {
          return game.progressCalls;
        },
        get completeCalls() {
          return game.completeCalls;
        },
        get phaseTime() {
          return game.phaseTime;
        },
        get cardPressesIgnored() {
          return game.cardPressesIgnored;
        },
        get cardShownAt() {
          return game.cardShownAt;
        },
        get paused() {
          return game.paused;
        },
      };
    }
  }

  private onScreenButtons(mouse: boolean): boolean {
    return mouse || ((this.controls?.touchSeen ?? false) && !(this.controls?.padConnected ?? false));
  }

  // ---------------------------------------------------------------- phases

  private showTitle(): void {
    this.phase = 'title';
    this.phaseTime = 0;
    this.phaseBefore = 0;
    this.cardShownAt = null;
    this.sim = createSim(LEVELS[this.levelIndex]!);
    this.view.show(this.levelIndex);
    this.view.snapCamera(this.sim);
    this.hud?.setLevel(this.levelIndex, LEVELS[this.levelIndex]!.name);
    this.hud?.setBerries(0);
    this.renderTitleCard();
  }

  private renderTitleCard(): void {
    const touch = this.controls?.touchSeen ?? false;
    const many = this.reached > 0;
    this.hud?.showCard({
      title: KEEB_KERB_TITLE,
      lines: [
        this.mouse
          ? 'Hold the mouse button and Keeb-Kerb comes to it. Point up high to float!'
          : touch
            ? 'Walk, jump, and press Jump again to float!'
            : this.padWords
              ? 'Walk with the stick. A to jump — and again to float!'
              : 'Walk with ← →. Space to jump — and again to float!',
      ],
      go: this.mouse ? 'Click to play!' : touch ? 'Tap to play!' : this.padWords ? 'Press A to play!' : 'Press Space to play!',
      ...(many
        ? {
            picker: {
              label: `Level ${this.levelIndex + 1} · ${LEVELS[this.levelIndex]!.name}`,
              canBack: this.levelIndex > 0,
              canForward: this.levelIndex < this.reached,
            },
          }
        : {}),
    });
  }

  private startLevel(index: number): void {
    // A copy ability goes on with her to the next level.
    const carried = this.phase === 'clear' ? (this.sim?.hero.ability ?? null) : null;
    this.levelIndex = index;
    const sim = createSim(LEVELS[index]!);
    sim.hero.ability = carried;
    this.sim = sim;
    this.accumulator = 0;
    this.fallsThisLevel = 0;
    this.phase = 'play';
    this.phaseTime = 0;
    this.phaseBefore = 0;
    this.cardShownAt = null;
    this.view.show(index);
    this.view.snapCamera(this.sim);
    this.hud?.hideCard();
    this.hud?.setLevel(index, LEVELS[index]!.name);
    this.hud?.setBerries(0);
    this.hud?.say(`Level ${index + 1}: ${LEVELS[index]!.name}!`, 1.8);
  }

  /** She touched the arch. Report it, then celebrate. */
  private reachGoal(): void {
    const last = this.levelIndex === KEEB_KERB_LEVEL_COUNT - 1;
    if (last) {
      if (!this.completed) {
        this.completed = true;
        this.completeCalls += 1;
        this.options.onComplete?.();
      }
      this.phase = 'finale';
      this.phaseTime = 0;
    this.phaseBefore = 0;
    this.cardShownAt = null;
      this.finaleBursts = 0;
      this.hud?.say('You did it!', CLEAR_PAUSE);
      return;
    }
    const next = this.levelIndex + 1;
    if (next > this.reached) {
      this.reached = next;
      this.progressCalls.push(next);
      this.options.onProgress?.(next);
    }
    this.phase = 'clear';
    this.phaseTime = 0;
    this.phaseBefore = 0;
    this.cardShownAt = null;
    this.hud?.say('Hooray!', CLEAR_PAUSE);
  }

  // ---------------------------------------------------------------- frame

  update(frame: MiniGameFrame): void {
    const controls = this.controls;
    const hud = this.hud;
    const sim = this.sim;
    if (!controls || !hud || !sim) return;
    const dt = Math.min(frame.dt, MAX_FRAME);

    if (frame.input.quit) {
      this.leave();
      return;
    }
    // A gamepad (the park's one reading of it) plays her too; while one is
    // connected the thumb buttons and the key hint step aside, and come back
    // when it is unplugged (Jim, 4 December).
    controls.feedPad(frame.input.pad);
    hud.setPad(controls.padConnected);
    // A mouse gets the buttons too, and a press anywhere else calls her to it.
    // With two players a mouse is hers from the start, moved yet or not: the keys are the other child's.
    const mouse = frame.input.mouse || (this.context?.hint?.() === 'none' && !this.context.touch);
    hud.setTouch(this.onScreenButtons(mouse));
    if (mouse !== this.mouse) {
      this.mouse = mouse;
      if (this.phase === 'title') this.renderTitleCard();
    }
    const at = FEET.copy(this.view.hero.root.position).project(this.camera);
    // Her feet on the page: in her own part of it with two players.
    const area = this.context?.hands?.area() ?? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    controls.comeToMouse(area.left + ((at.x + 1) / 2) * area.width, area.top + ((1 - at.y) / 2) * area.height, area.height * MOUSE_ABOVE, dt);

    // The pad's Start pauses: everything holds still under a menu where A or
    // Start resumes and B quits, and B does nothing in play (Jim, 5 December:
    // "make it start to pause and then a menu with b to quit if on gamepad").
    if (this.paused) {
      if (controls.takeBack()) {
        this.leave();
        return;
      }
      if (controls.takeStart() || controls.takeConfirm()) {
        this.paused = false;
        hud.hidePause();
      }
      // Nothing pressed in the menu reaches the game, not even the A that resumed.
      controls.clearPresses();
      return;
    }
    if (controls.takeStart()) {
      this.paused = true;
      controls.clearPresses();
      hud.showPause();
      return;
    }
    controls.takeBack();
    this.phaseBefore = this.phaseTime;
    this.phaseTime += dt;

    switch (this.phase) {
      case 'title': {
        const step = controls.takeStep() || hud.takePickerStep();
        if (step !== 0) {
          const next = Math.max(0, Math.min(this.reached, this.levelIndex + step));
          if (next !== this.levelIndex) {
            this.levelIndex = next;
            this.showTitle();
          }
        }
        const go = controls.takeConfirm() || hud.takeCardPress();
        if (go && this.phaseTime > 0.2) this.startLevel(this.levelIndex);
        break;
      }
      case 'play':
        this.runSim(sim, dt, controls);
        break;
      case 'clear': {
        this.runSim(sim, dt, controls);
        if (crossed(this.phaseBefore, this.phaseTime, CLEAR_PAUSE)) {
          const next = this.levelIndex + 1;
          this.cardShownAt = this.phaseTime;
          hud.showCard({
            title: 'Hooray!',
            lines: [berryLine(sim.berries), `Next: ${LEVELS[next]!.name}`],
            go: this.mouse ? 'Click to go on!' : controls.padConnected ? 'Press A to go on!' : controls.touchSeen ? 'Tap to go on!' : 'Space to go on!',
          });
        }
        const go = this.cardAnswered(controls, hud, CARD_LOCKOUT);
        if (go || this.phaseTime > CLEAR_PAUSE + 6) this.startLevel(this.levelIndex + 1);
        break;
      }
      case 'finale': {
        this.runSim(sim, dt, controls);
        if (this.finaleBursts < 6 && this.phaseTime > this.finaleBursts * 0.5) {
          this.finaleBursts += 1;
          this.view.celebrate(sim.level.goal.x + (this.finaleBursts % 2 ? -1.5 : 1.5), sim.level.goal.y + 3);
        }
        if (crossed(this.phaseBefore, this.phaseTime, CLEAR_PAUSE)) {
          this.cardShownAt = this.phaseTime;
          hud.showCard({
            title: 'You did it!',
            lines: ['Keeb-Kerb made it all the way home.', 'Every level, done!'],
            go: this.mouse ? 'Click to finish' : controls.padConnected ? 'Press A to finish' : controls.touchSeen ? 'Tap to finish' : 'Space to finish',
          });
        }
        if (this.cardAnswered(controls, hud, FINALE_LOCKOUT)) this.leave();
        break;
      }
    }

    const hero = sim.hero;
    hud.setActionWord(hero.full ? 'Spit!' : hero.puffed ? 'Puff' : hero.ability ? ABILITY[hero.ability].verb : 'Inhale');
    hud.setAbility(hero.ability);
    hud.setMouthful(hero.full, hero.mouthful);
    hud.update(dt);
    this.view.update(sim, dt);
  }

  /**
   * Whether the card was answered this frame, once it may be: `hold` seconds
   * after it came up, by the game's clock. Called every frame of the phase, so
   * every press is spent as it comes: one made before then (a jump still being
   * mashed as she reaches the goal, and on through the card's arrival) is
   * thrown away, never kept for the moment the hold ends. Only a press made
   * after it counts.
   */
  private cardAnswered(controls: KeebControls, hud: KeebHud, hold: number): boolean {
    const key = controls.takeConfirm();
    const tap = hud.takeCardPress();
    if (!key && !tap) return false;
    if (this.cardShownAt !== null && this.phaseTime - this.cardShownAt > hold) return true;
    this.cardPressesIgnored += 1;
    return false;
  }

  /**
   * Steps the sim at its fixed rate and answers its events.
   *
   * The controls are read **only on a frame that steps**. Reading consumes a
   * tap's latch, and at 120 Hz a frame and a step are the same 8.3 ms, so
   * jitter makes plenty of frames take no step at all: read on one of those
   * and a quick tap on an iPhone is spent on nothing.
   */
  private runSim(sim: Sim, dt: number, controls: KeebControls): void {
    this.accumulator += dt;
    if (this.accumulator < STEP) return;
    const input: KeebInput = controls.read();
    let steps = 0;
    while (this.accumulator >= STEP && steps < 16) {
      this.accumulator -= STEP;
      steps += 1;
      stepSim(sim, input);
      this.view.react(sim.events);
      for (const event of sim.events) {
        if (event.kind === 'berry') this.hud?.setBerries(sim.berries);
        if (event.kind === 'checkpoint') this.hud?.say('Checkpoint!');
        // Every tip names what she presses on the screen she has: a key, or a button to tap.
        const touch = this.onScreenButtons(this.mouse);
        if (event.kind === 'gain' && event.ability) this.hud?.say(touch ? ABILITY[event.ability].touchTip : ABILITY[event.ability].tip, 2.4);
        // A friend with a power in her cheeks: say how to take it, the first few times.
        if (event.kind === 'swallow' && event.ability && this.swallowTips < 3) {
          this.swallowTips += 1;
          this.hud?.say(touch ? `Tap ▼ to swallow — get ${ABILITY[event.ability].name}!` : this.padWords ? `Push the stick down to swallow — get ${ABILITY[event.ability].name}!` : `Press ↓ to swallow — get ${ABILITY[event.ability].name}!`, 2.4);
        }
        if (event.kind === 'fall') {
          // The second fall in a level gets the one tip that makes every pit easy.
          this.fallsThisLevel += 1;
          this.hud?.say(this.fallsThisLevel === 1 ? 'Whoops! Up you float!' : this.mouse ? 'Hold the button up high to float!' : touch ? 'Tap Jump in the air to float!' : this.padWords ? 'Press A in the air to float!' : 'Press Space in the air to float!', 2.2);
        }
        if (event.kind === 'goal' && this.phase === 'play') this.reachGoal();
      }
    }
  }

  private leave(): void {
    this.context?.finish({
      id: this.id,
      outcome: this.completed ? 'finished' : 'quit',
      message: this.completed ? 'Keeb-Kerb made it home!' : 'See you soon, Keeb-Kerb!',
    });
  }

  resize(width: number, height: number): void {
    this.view.resize(width, height);
  }

  dispose(): void {
    this.controls?.dispose();
    this.hud?.dispose();
    this.view.dispose();
    if (import.meta.env.DEV) delete (globalThis as { __keebKerb?: KeebKerbDebug }).__keebKerb;
  }
}

/** Builds the game once the Artist's Keeb-Kerb is read (`glbAsset.ts`): behind the curtain, with the chunk. */
export async function createKeebKerb(options: KeebKerbOptions): Promise<MiniGame> {
  return new KeebKerb(options, await loadKeebKerbAsset('hero'));
}

/** The clear card's first line. Never "found 0 berries": getting there was the point. */
function berryLine(berries: number): string {
  if (berries === 0) return 'Keeb-Kerb made it across!';
  return `Keeb-Kerb found ${berries} berr${berries === 1 ? 'y' : 'ies'}!`;
}
