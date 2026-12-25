import { companionBehind, type Player, type RideExit, type RideHolder } from '../../entities/Player';
import { LIFT_COMPANION_BACK } from '../liftCompanion';
import type { FloorInfo, LiftPanelSource, LiftPanelState } from '../building/liftRide';
import { liftDoorOpenness, LIFT_COMING_SECONDS, LIFT_STEP_SECONDS, smoothstep01, type LiftPhase } from './phases';

/**
 * **The one lift, whatever its stops are.**
 *
 * There are three kinds of lift in the park and they are one lift:
 *
 * - the hotel's (`hotel/HotelLift.ts`) and the castle's (`building/liftRide.ts`)
 *   are **portal** lifts — each floor is its own space, hundreds of metres from
 *   the next, so nothing travels: the iris closes and the doors open somewhere
 *   else (ARCHITECTURE-DECISIONS Decision 3);
 * - the rides' (`lift/RideLift.ts`) stand beside a ride's stairs, and **both
 *   stops are in the park**: a real car rises from the ground to the deck with
 *   her in it. Jim, 19 Dec 2026: *"rides will need a lift up where they have
 *   stairs to get in, re-using lift code from before, but without
 *   multi-floors, ie floors all in the same space."*
 *
 * The two portal lifts grew the same six phases, the same call button, the
 * same glide in and out and the same companion behind her independently, and
 * that duplication is what let one of them draw doors and the other draw none
 * (issue #450, `phases.ts`). So everything a lift *is* lives here, once — the
 * phases and their timing, the panel's two-method seam (`floors()`/`go(n)`)
 * and its call button, boarding her, holding her, letting her go, stepping her
 * out — and each lift says only what is its own: where its stops are, when she
 * is at its doors, the step across its doorway, and how it gets from one stop
 * to the next (a portal, or a car that climbs).
 *
 * `ui/LiftPanel.ts` drives all three through {@link LiftPanelSource}, unedited.
 */

/** A floor a lift serves, as the panel names it. */
export interface LiftStop {
  /** "Ground floor", "The roof", "Skyride platform". */
  readonly name: string;
  /** What the round button says ({@link Lift.buttonFace}). */
  readonly glyph: string;
}

/** A point she is posed at, world metres. */
export interface LiftPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * **One step across a lift's doorway**, in or out: from where she is to where
 * she ends up, bent through `via` (the doorway itself) where a straight line
 * from wherever she stopped would clip a jamb. Facing `facing` throughout.
 */
export interface LiftStep {
  readonly from: LiftPoint;
  readonly via?: { readonly x: number; readonly z: number };
  readonly to: LiftPoint;
  readonly facing: number;
}

/** What every lift asks of the game round it. */
export interface LiftDeps {
  player(): Player | null;
  /** Stops any tap-to-move walk in progress before she boards. */
  cancelWalk(): void;
}

export abstract class Lift<S extends LiftStop> implements LiftPanelSource {
  protected phase: LiftPhase = 'away';
  /** Seconds since {@link phase} began. */
  protected phaseT = 0;
  /** Where she got on, and where she pressed for. */
  protected from: S;
  protected to: S;
  /** Every stop, bottom first: a stop's index is its place here. */
  protected readonly stops: readonly S[];
  protected readonly deps: LiftDeps;

  private travelled = false;
  /** 0 → 1 through the current step, then held at its end. */
  private stepT = 1;
  private readonly stepFrom = { x: 0, y: 0, z: 0 };
  private readonly stepVia = { x: 0, z: 0 };
  private readonly stepTo = { x: 0, y: 0, z: 0 };
  private stepFacing = 0;

  /** Who has her while she is in the car — see `RideHolder`. */
  protected readonly holder: RideHolder;

  constructor(holding: string, stops: readonly S[], deps: LiftDeps) {
    if (stops.length === 0) throw new Error(`${holding}: a lift needs a stop`);
    this.stops = stops;
    this.deps = deps;
    this.from = stops[0]!;
    this.to = stops[0]!;
    this.holder = {
      holding,
      letGo: () => this.letGo(),
      // Her companion stands in the car behind her — she rides near its mouth,
      // facing the doors, and the car is deep enough behind her for one of them
      // (`liftCompanion.ts`). Through the door, it goes first.
      companion: { beside: (seat) => { const player = this.deps.player(); return player !== null && companionBehind(player, LIFT_COMPANION_BACK, seat); } },
    };
  }

  // ------------------------------------------------- what each lift says

  /** What a stop's round button shows: its letter or number, or a drawing where a lift has one for it. */
  protected buttonFace(stop: S): Pick<FloorInfo, 'glyph' | 'icon'> {
    return { glyph: stop.glyph };
  }

  /** The stop she is at, or in the car at — null when she is nowhere near this lift. */
  protected abstract here(): S | null;
  /** Is she standing where the call button is offered, at `here`? */
  protected abstract atDoors(player: Player, here: S): boolean;
  /** Seconds the car takes from `from` to `to` (the indicator counts meanwhile). */
  protected abstract travelSeconds(from: S, to: S): number;
  /** In through `here`'s doors, from wherever she stopped walking. */
  protected abstract boarding(player: Player, here: S): LiftStep;
  /** Out of the car at `stop`; `player` is already posed in its car. */
  protected abstract alighting(player: Player, stop: S): LiftStep;
  /**
   * **The car has done its travelling time; get her to `to`.** A portal fires
   * its iris and calls `arrived` behind it; a car that climbs is there already
   * and calls it at once. `arrived` must not be called if the lift has let her
   * go by then ({@link holds} says).
   */
  protected abstract arrive(to: S, arrived: () => void): void;
  /** Where she is put down when let go mid-ride: the step out at whichever stop she is at. */
  protected abstract letOut(player: Player): RideExit;

  /**
   * One frame of `going`. A portal holds her where boarding left her; a car
   * that climbs carries her with it, `t01` of the way.
   */
  protected travelling(player: Player, dt: number, _t01: number): void {
    this.holdStep(player, dt);
  }

  /** Seconds between a call and her being drawn in, at `here`. */
  protected comingSeconds(_here: S): number {
    return LIFT_COMING_SECONDS;
  }

  /** What the readout says while travelling. */
  protected goingIndicator(): string {
    return `${this.to.name}…`;
  }

  // -------------------------------------------------------------- the seam

  floors(): readonly FloorInfo[] {
    const here = this.here();
    // Top first: that is the way a lift panel reads, and the way a child looks
    // at a building — the roof is up there, so its button is up there.
    const list: FloorInfo[] = [];
    for (let index = this.stops.length - 1; index >= 0; index -= 1) {
      const stop = this.stops[index]!;
      list.push({ index, name: stop.name, ...this.buttonFace(stop), here: stop === here, reachable: this.phase === 'aboard' });
    }
    return list;
  }

  go(n: number): void {
    if (this.phase !== 'aboard') return;
    const here = this.here();
    if (!here) return;
    const target = this.stops[Math.max(0, Math.min(this.stops.length - 1, Math.round(n)))];
    if (!target) return;
    if (target === here) {
      // Pressing the floor you are already on means "let me out here", which is
      // the only way out of the car that does not need a second control.
      this.beginAlight(here);
      return;
    }
    this.from = here;
    this.to = target;
    this.phase = 'going';
    this.phaseT = 0;
    this.travelled = false;
  }

  panelState(): LiftPanelState | null {
    switch (this.phase) {
      case 'waiting':
        return { mode: 'call', indicator: this.hereName() };
      case 'coming':
        return { mode: 'coming', indicator: 'on its way…' };
      case 'aboard':
        return { mode: 'floors', indicator: this.hereName() };
      case 'going':
        return { mode: 'going', indicator: this.goingIndicator() };
      case 'alighting':
        // The doors are opening on the floor she pressed — the ding.
        return { mode: 'going', indicator: this.hereName(), arrived: true };
      default:
        return null;
    }
  }

  call(): void {
    if (this.phase !== 'waiting') return;
    this.phase = 'coming';
    this.phaseT = 0;
  }

  /**
   * **How far apart the door leaves are** — 0 shut, 1 wide open. The rule is
   * `phases.ts`'s, so every lift's doors open and shut on the same beats.
   */
  doorOpenness(): number {
    return liftDoorOpenness(this.phase, this.phaseT);
  }

  /**
   * True while this lift has her — a portal asks before it poses her in a new
   * alcove, so a ride she was let off half way never moves her again.
   */
  holds(player: Player): boolean {
    return player.rideHolder === this.holder;
  }

  /** True while she is in the car: boarding, choosing, travelling or stepping out. */
  get carrying(): boolean {
    return this.ridingUs();
  }

  // -------------------------------------------------------------- the frame

  update(dt: number): void {
    const player = this.deps.player();
    if (!player) return;

    // Any other ride owns the character outright — two things posing one
    // character is how you get a child stuck in a wall.
    if (player.riding && !this.ridingUs()) {
      this.phase = 'away';
      return;
    }

    const here = this.here();
    this.phaseT += dt;

    switch (this.phase) {
      case 'away':
      case 'waiting': {
        if (!here || !this.atDoors(player, here)) {
          this.phase = 'away';
          return;
        }
        this.phase = 'waiting';
        return;
      }
      case 'coming': {
        // She may wander off while it comes — in which case never mind.
        // Grabbing her from across the room was the reviewer's first finding
        // on PR #247.
        if (!here || !this.atDoors(player, here)) {
          this.phase = 'away';
          return;
        }
        if (this.phaseT < this.comingSeconds(here)) return;
        this.deps.cancelWalk();
        player.beginRide(this.holder);
        // Every lift carries her in her wheelchair, if she uses one (`Player.ridesInChair`).
        player.ridesInChair = player.usesWheelchair;
        this.beginStep(this.boarding(player, here));
        this.phase = 'aboard';
        this.phaseT = 0;
        return;
      }
      case 'aboard': {
        this.holdStep(player, dt);
        return;
      }
      case 'going': {
        const seconds = this.travelSeconds(this.from, this.to);
        this.travelling(player, dt, smoothstep01(this.phaseT / seconds));
        if (this.phaseT >= seconds && !this.travelled) {
          this.travelled = true;
          // Alighting starts when she is there: for a portal at the iris's
          // midpoint, not on this line — begun here, the step posed her in the
          // new room from the next frame while the iris had barely begun to
          // close, and showed the roof garden through a wide-open iris.
          const to = this.to;
          this.arrive(to, () => this.beginAlight(to));
        }
        return;
      }
      case 'alighting': {
        this.holdStep(player, dt);
        if (this.stepT >= 1) {
          this.phase = 'away';
          player.endRide({ x: this.stepTo.x, y: this.stepTo.y, z: this.stepTo.z, facing: this.stepFacing });
          this.alighted(player);
        }
        return;
      }
    }
  }

  /** She has stepped out and is on her own feet again. */
  protected alighted(_player: Player): void {}

  // ------------------------------------------------------------- internals

  /** True while *we* are the ride posing the character. */
  protected ridingUs(): boolean {
    return this.phase === 'aboard' || this.phase === 'going' || this.phase === 'alighting';
  }

  private hereName(): string {
    return this.here()?.name ?? '';
  }

  /**
   * Off the lift **now**, wherever it had got to — out at the stop she is at,
   * the same step-out an ordinary arrival ends on.
   */
  private letGo(): void {
    const player = this.deps.player();
    if (!player) return;
    this.phase = 'away';
    this.travelled = true;
    player.endRide(this.letOut(player));
    this.alighted(player);
  }

  /**
   * Stepping out at `stop`. **Every point comes from the lift, not from where
   * she was a frame ago**: a portal calls this behind its iris, once she has
   * been posed in the new alcove, and the castle's lift once read her old
   * position here and glided her three hundred metres across open nothing.
   */
  private beginAlight(stop: S): void {
    const player = this.deps.player();
    if (!player) return;
    this.beginStep(this.alighting(player, stop));
    this.phase = 'alighting';
    this.phaseT = 0;
  }

  private beginStep(step: LiftStep): void {
    this.stepFrom.x = step.from.x;
    this.stepFrom.y = step.from.y;
    this.stepFrom.z = step.from.z;
    // Straight, unless a doorway to bend through was given.
    this.stepVia.x = step.via?.x ?? (step.from.x + step.to.x) / 2;
    this.stepVia.z = step.via?.z ?? (step.from.z + step.to.z) / 2;
    this.stepTo.x = step.to.x;
    this.stepTo.y = step.to.y;
    this.stepTo.z = step.to.z;
    this.stepFacing = step.facing;
    this.stepT = 0;
  }

  /**
   * One frame of the step — in through the doors, or out of them — then held
   * at its end. A quadratic curve bent through the doorway: nothing here is
   * collided against (it is half a second of choreography), so the curve is
   * the only thing keeping her out of the jamb.
   */
  protected holdStep(player: Player, dt: number, lift = 0): void {
    this.stepT = Math.min(1, this.stepT + dt / LIFT_STEP_SECONDS);
    const t = smoothstep01(this.stepT);
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    player.setRidePose(
      a * this.stepFrom.x + b * this.stepVia.x + c * this.stepTo.x,
      // flat-ok: the step's own two heights, interpolated; a lift's rise is added on top
      this.stepFrom.y + (this.stepTo.y - this.stepFrom.y) * t + lift,
      a * this.stepFrom.z + b * this.stepVia.z + c * this.stepTo.z,
      this.stepFacing,
    );
  }

  /** True while she is being glided in or out, rather than held. */
  protected get stepping(): boolean {
    return this.stepT < 1;
  }
}
