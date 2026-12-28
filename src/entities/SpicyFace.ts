import type { CharacterModel } from './CharacterModel';

/**
 * **Her face goes red with spicy sauce**, a bite at a time (Jim, 28 December
 * 2026: *"make the red face effect fill up on the face per-bite"*): each bite
 * lifts the line from her chin by its share, and the last one fills it. Then it
 * stays a while, and fades. Left half way, it is the same from where it had got to.
 */
/** Seconds one bite's share takes to rise, less than there are between two. */
export const RISES = 0.34;
/** Long enough to walk off and take a selfie. Nothing counts it while a book or a menu has the screen. */
export const STAYS = 60;
export const FADES = 2.5;
/** What is left of the last time, gone before the first bite of the next. */
const CLEARS = 0.6;

export class SpicyFace {
  private up = 0;
  private to = 0;
  /** What the last bite lifted it by. */
  private share = 1;
  private strength = 0;
  private left = 0;
  private fades = FADES;
  private eating = false;
  private on: CharacterModel | null = null;
  /** Seconds since she had finished them and was red all over, while she is; or null. */
  since: number | null = null;

  /** She has some in her hand, and has had none of it. */
  begin(): void {
    this.eating = true;
    this.since = null;
    this.left = 0;
    this.fades = CLEARS;
  }

  /** `share` of them eaten, 0 to 1. */
  bite(share: number): void {
    this.fades = FADES;
    this.strength = 1;
    this.share = share - this.up;
    this.to = share;
    if (share < 1) return;
    this.eating = false;
    this.left = RISES + STAYS;
  }

  /** She will have no more of them: red as far as it had got, and as long. */
  leave(): void {
    if (!this.eating) return;
    this.eating = false;
    this.to = this.up;
    this.fades = FADES;
    this.left = STAYS;
  }

  /** How far up it is, and how much of it there is: 1 is red all over. */
  get level(): number {
    return this.strength > 0 ? this.up : 0;
  }
  /** What a child would call a red face: up over her mouth, and not half faded. */
  get isRed(): boolean {
    return this.up > 0.49 && this.strength >= 0.5;
  }
  get red(): number {
    return this.up * this.strength;
  }

  update(dt: number, model: CharacterModel): void {
    if (this.strength <= 0 && this.on === null) return;
    if (this.since !== null) this.since += dt;
    this.left -= dt;
    // Between two bites it holds.
    const holds = this.left > 0 || (this.eating && this.fades === FADES);
    if (!holds) this.strength = Math.max(0, this.strength - dt / this.fades);
    if (this.up < this.to && holds) {
      this.up = Math.min(this.to, this.up + (dt / RISES) * this.share);
      if (this.up === 1) this.since = 0;
    }
    if (this.strength === 0) {
      this.up = this.to = 0;
      this.since = null;
    }
    // Hers now: a change of clothes is a new model.
    model.flush(this.up, this.strength);
    this.on = this.strength > 0 ? model : null;
  }
}
