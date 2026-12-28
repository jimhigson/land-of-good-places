import type { CharacterModel } from './CharacterModel';

/**
 * **Her face goes red after spicy sauce** (Jim, 28 December 2026: *"after
 * eating the character's face should go red, no matter if anything else is also
 * on them"*). It comes up from her chin, stays a while, and fades.
 */
export const RISES = 1;
export const STAYS = 10;
export const FADES = 2.5;

export class SpicyFace {
  private left = 0;
  private up = 0;
  private strength = 0;
  private on: CharacterModel | null = null;
  /** Seconds since she had finished them, while she is red; null when she is not. */
  since: number | null = null;

  /** Once more from now, however red she is already. */
  start(): void {
    this.left = RISES + STAYS;
    this.since = 0;
  }

  get red(): number {
    return this.up * this.strength;
  }

  update(dt: number, model: CharacterModel): void {
    if (this.left <= 0 && this.strength <= 0 && this.on === null) return;
    if (this.since !== null) this.since += dt;
    if (this.left > 0) {
      this.left -= dt;
      this.up = Math.min(1, this.up + dt / RISES);
      this.strength = Math.min(1, this.strength + dt / 0.3);
    } else {
      this.strength = Math.max(0, this.strength - dt / FADES);
      if (this.strength === 0) this.up = 0;
    }
    // Hers now: a change of clothes is a new model.
    model.flush(this.up, this.strength);
    this.on = this.strength > 0 ? model : null;
    if (!this.on) this.since = null;
  }
}
