import type { LiftPanelSource } from '../world/building/liftRide';
import type { Actor } from '../world/players';
import { LiftChooser } from './LiftChooser';

/**
 * **One child's own plate for one lift, in her own pane**, for a child who is
 * not player one (whose panel is `ui/LiftPanel.ts`, the page's): "Call the
 * lift" at its doors and every floor in the car (`LiftChooser`), worked by her
 * own use button and her own stick or keys. Each child sees her own floor
 * choices at every lift: the hotel's was the first, and this is the same
 * thing for the castle's and the rides'.
 *
 * Made the first time her lift has something to show, so a park with one
 * player never builds one. While it is up her use button is the plate's and
 * her chips are put away (`ActorScreen.takeControls`): a child with no screen
 * (a check's stand-in) has no plate and keeps her chips.
 */
export class LiftPlate {
  private chooser: LiftChooser | null = null;
  private give: (() => void) | null = null;
  private readonly lift: LiftPanelSource;

  constructor(lift: LiftPanelSource) {
    this.lift = lift;
  }

  /** Whether her plate is up: her floors are on it, not on chips. */
  get showing(): boolean {
    return this.chooser?.showing ?? false;
  }

  /** One frame for `actor`, or for nobody (`null`: the lift is not hers now, so the plate goes away). */
  update(actor: Actor | null, dt: number): void {
    const screen = actor?.screen;
    if (!this.chooser) {
      if (!screen || this.lift.panelState() === null) return;
      this.chooser = new LiftChooser(screen.overlay(), this.lift);
    }
    const { chooser } = this;
    if (screen && actor) chooser.update(actor.controls, dt);
    else chooser.hide();
    if (chooser.showing && !this.give && screen) this.give = screen.takeControls({ press: () => chooser.press() });
    else if (!chooser.showing && this.give) {
      this.give();
      this.give = null;
    }
  }

  dispose(): void {
    this.give?.();
    this.give = null;
    this.chooser?.dispose();
    this.chooser = null;
  }
}
