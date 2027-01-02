import './liftChooser.css';
import { iconSvg } from '../core/icons';
import type { FloorInfo, LiftPanelMode, LiftPanelSource } from '../world/building/liftRide';
import { LIFT_THING } from '../world/lift/LiftAlcove';
import { playLiftDing, playOpenChime } from './chime';
import { thingIcon } from './thingIcon';
import { useKeyHtml } from './useKey';

/** How far the stick or the keys must be pushed to step to the next floor, and how far back before the next push counts. */
const STEER_FIRE = 0.6;
const STEER_REARM = 0.3;
/** Held, it steps on: after this long, then this often. */
const STEER_REPEAT_AFTER = 0.4;
const STEER_REPEAT_EVERY = 0.18;

/** What of a child's controls the floors are chosen with. */
export interface ChooserControls {
  readonly manualMoveActive: boolean;
  readonly moveY: number;
}

/**
 * **A lift's buttons for a child who is not player one**, in her own pane.
 *
 * Player one's lift panel (`LiftPanel.ts`) is worked by the page's own focus:
 * Tab, Enter and the pointer, which are one child's. This is the same plate
 * (the same CSS, the same words, the same seam: `LiftPanelSource`) with no
 * focus in it: her own use button calls the lift and presses the lit floor
 * ({@link press}), and her own stick or keys move the light up and down
 * ({@link update}). A finger or a click on a button works too.
 *
 * Nothing here knows which lift it is: the hotel's is its first user.
 */
export class LiftChooser {
  private readonly root: HTMLElement;
  private readonly indicator: HTMLElement;
  private readonly floorButtons = new Map<number, HTMLButtonElement>();
  /** Top first, as the plate reads. */
  private readonly order: number[] = [];
  private readonly key: HTMLElement;
  private readonly lift: LiftPanelSource;

  private mode: LiftPanelMode | null = null;
  private indicatorText = '';
  private wasArriving = false;
  /** The floor the light is on, by its index. */
  private focused = -1;
  private armed = true;
  private held = 0;

  constructor(container: HTMLElement, lift: LiftPanelSource) {
    this.lift = lift;
    this.root = document.createElement('div');
    this.root.className = 'lift-panel lift-chooser';
    this.root.dataset.show = 'false';

    const plate = document.createElement('div');
    plate.className = 'lift-plate';

    const head = document.createElement('div');
    head.className = 'lift-head';
    const glyph = document.createElement('span');
    glyph.className = 'lift-head-glyph';
    glyph.append(thingIcon(LIFT_THING, 'lift'));
    this.indicator = document.createElement('span');
    this.indicator.className = 'lift-indicator';
    head.append(glyph, this.indicator);

    const call = document.createElement('button');
    call.type = 'button';
    call.tabIndex = -1;
    call.className = 'lift-call';
    call.setAttribute('aria-label', 'Call the lift');
    call.innerHTML =
      '<span class="lift-call-disc"><span class="lift-call-arrows">⬍</span></span>' +
      `<span class="lift-call-word">Call the lift ${useKeyHtml()}</span>`;
    call.addEventListener('click', () => this.call());

    const floors = document.createElement('div');
    floors.className = 'lift-floors';
    for (const floor of this.lift.floors()) {
      const button = this.buildFloorButton(floor);
      this.floorButtons.set(floor.index, button);
      this.order.push(floor.index);
      floors.append(button);
    }
    // Her own keycap, on whichever floor the light is on.
    const holder = document.createElement('span');
    holder.className = 'lift-chooser-key';
    holder.innerHTML = useKeyHtml();
    this.key = holder;

    plate.append(head, call, floors);
    this.root.append(plate);
    container.append(this.root);
  }

  /** Whether the plate is up: her use button is its. */
  get showing(): boolean {
    return this.mode !== null;
  }

  /** Her use button: calls the lift, or presses the floor the light is on. */
  press(): void {
    if (this.mode === 'call') this.call();
    else if (this.mode === 'floors') this.lift.go(this.focused);
  }

  /** One frame: what the plate shows, and her stick or keys moving the light. */
  update(controls: ChooserControls | null, dt: number): void {
    const state = this.lift.panelState();
    if (!state) {
      if (this.mode !== null) {
        this.mode = null;
        this.root.dataset.show = 'false';
      }
      return;
    }
    if (state.indicator !== this.indicatorText) {
      this.indicatorText = state.indicator;
      this.indicator.textContent = state.indicator;
    }
    const arrived = state.arrived === true;
    if (arrived && !this.wasArriving) playLiftDing();
    this.wasArriving = arrived;

    if (state.mode !== this.mode) {
      if (state.mode === 'floors' && this.mode === 'coming') playLiftDing();
      this.mode = state.mode;
      this.root.dataset.show = 'true';
      this.root.dataset.mode = state.mode;
      // In the car, the light starts on the topmost floor she is not on: that is what a lift is for.
      if (state.mode === 'floors') {
        const floors = this.lift.floors();
        this.focus((floors.find((floor) => !floor.here) ?? floors[0])?.index ?? -1);
        this.armed = false;
      }
    }
    if (state.mode === 'floors' || state.mode === 'going') this.lightFloors();
    if (state.mode === 'floors' && controls) this.steer(controls.manualMoveActive ? controls.moveY : 0, dt);
  }

  /** Put away: the lift is not hers just now. */
  hide(): void {
    if (this.mode === null) return;
    this.mode = null;
    this.root.dataset.show = 'false';
  }

  dispose(): void {
    this.root.remove();
  }

  private call(): void {
    if (this.mode !== 'call') return;
    playOpenChime();
    this.lift.call();
  }

  /** Up and down, one floor a push, held to step on. +Y is up the screen, which is up the plate. It stops at either end. */
  private steer(moveY: number, dt: number): void {
    const push = Math.abs(moveY);
    if (push < STEER_REARM) {
      this.armed = true;
      this.held = 0;
      return;
    }
    if (push < STEER_FIRE) return;
    if (this.armed) {
      this.armed = false;
      this.held = 0;
    } else {
      this.held += dt;
      if (this.held < STEER_REPEAT_AFTER) return;
      this.held -= STEER_REPEAT_EVERY;
    }
    const at = Math.max(0, this.order.indexOf(this.focused));
    const to = Math.min(this.order.length - 1, Math.max(0, at + (moveY > 0 ? -1 : 1)));
    this.focus(this.order[to] ?? this.focused);
  }

  private focus(index: number): void {
    if (index === this.focused && this.key.parentElement) return;
    this.floorButtons.get(this.focused)?.removeAttribute('data-focus');
    this.focused = index;
    const button = this.floorButtons.get(index);
    if (!button) return;
    button.dataset.focus = 'true';
    button.append(this.key);
  }

  private buildFloorButton(floor: FloorInfo): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    // Never the page's focus: that is player one's, and Enter would press it for her.
    button.tabIndex = -1;
    button.className = 'lift-floor';
    button.dataset.here = 'false';
    button.innerHTML =
      `<span class="lift-floor-disc">${floor.icon ? iconSvg(floor.icon) : floor.glyph}</span>` +
      `<span class="lift-floor-name">${floor.name}</span>` +
      '<span class="lift-floor-here">you are here</span>';
    button.addEventListener('click', () => {
      button.blur();
      this.lift.go(floor.index);
    });
    return button;
  }

  private lightFloors(): void {
    for (const floor of this.lift.floors()) {
      const button = this.floorButtons.get(floor.index);
      if (!button) continue;
      const here = floor.here ? 'true' : 'false';
      if (button.dataset.here !== here) button.dataset.here = here;
      const disabled = !floor.reachable && !floor.here;
      if (button.disabled !== disabled) button.disabled = disabled;
    }
  }
}
