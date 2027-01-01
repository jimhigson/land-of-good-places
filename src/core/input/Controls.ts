import type { ControlGate, PlayerControls } from './PlayerControls';

/**
 * Something that can have her controls: the map, a book, a menu, the park.
 */
export interface ControlOwner {
  readonly name: string;
  /**
   * Takes this frame's controls and acts on them, or answers `false` having
   * touched nothing: not now, ask the next. `dt` is real seconds.
   */
  control(input: PlayerControls, dt: number): boolean;
}

/**
 * **Who has the controls, decided in one place, once a frame.**
 *
 * The owners are asked in order, most modal first, and the first to say yes
 * has them; everything after it, this frame, hears nothing
 * ({@link ControlGate.silence}). Nobody saying yes leaves them with the park:
 * her walking, hopping and zooming, and whatever she is riding.
 *
 * The use button is the one press not delivered here. `world/InteractRouter.ts`
 * delivers it later in the frame, once the selection has settled, through a
 * claim each owner makes there.
 */
export class Controls {
  private readonly owners: readonly ControlOwner[];
  private holderName = 'park';

  constructor(owners: readonly ControlOwner[]) {
    this.owners = owners;
  }

  /** Who had them this frame: an owner's name, or `'park'`. */
  get holder(): string {
    return this.holderName;
  }

  /** Hands them out. True when the park keeps them. */
  give(input: PlayerControls & Pick<ControlGate, 'silence'>, dt: number): boolean {
    for (const owner of this.owners) {
      if (!owner.control(input, dt)) continue;
      this.holderName = owner.name;
      input.silence();
      return false;
    }
    this.holderName = 'park';
    return true;
  }
}
