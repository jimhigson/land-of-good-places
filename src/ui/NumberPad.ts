import { isShirtNumber } from '../state/types';

/** The number, and whether the next digit goes on the end of it. */
export interface Typed {
  readonly number: number;
  readonly open: boolean;
}

/**
 * The number after `digit` is pressed: 7 is one press and 17 two. A digit goes
 * on the end of one just begun, and begins afresh otherwise, so there is
 * nothing to rub out. `null` for a 0 with nothing before it.
 */
export function typeDigit({ number, open }: Typed, digit: number): Typed | null {
  const joined = number * 10 + digit;
  if (open && isShirtNumber(joined)) return { number: joined, open: false };
  return digit === 0 ? null : { number: digit, open: true };
}

/** The keys 0 to 9 of a keyboard, by `KeyboardEvent.code`. */
export const DIGIT_KEYS: ReadonlySet<string> = /* @__PURE__ */ new Set(Array.from({ length: 10 }, (_, i) => [`Digit${i}`, `Numpad${i}`]).flat());

/**
 * **The number on the back of her football shirt, typed on ten big buttons**,
 * with the number so far beside them in the shirt's own colours. In her
 * wardrobe it is one more line for the arrows (`CharacterCreation.nav`): they
 * only go along it, and the use button presses.
 */
export class NumberPad {
  readonly row = document.createElement('div');
  private readonly shown = document.createElement('output');
  private readonly buttons: readonly HTMLButtonElement[];
  private at = 0;
  private typed: Typed;
  private readonly onPick: (number: number) => void;

  constructor(number: number, onPick: (number: number) => void) {
    this.typed = { number, open: false };
    this.onPick = onPick;
    this.row.className = 'charcreate-number';
    this.shown.className = 'charcreate-number-shown';
    this.buttons = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((digit, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'charcreate-digit';
      button.textContent = String(digit);
      button.addEventListener('click', () => {
        this.at = i;
        this.press(digit);
      });
      return button;
    });
    this.row.append(this.shown, ...this.buttons);
    this.show();
  }

  press(digit: number): void {
    const next = typeDigit(this.typed, digit);
    if (!next) return;
    this.typed = next;
    this.show();
    this.onPick(next.number);
  }

  /** Something else was chosen: the next digit is a new number. */
  close(): void {
    this.typed = { ...this.typed, open: false };
    this.show();
  }

  /** The shirt's colours, for the number so far. */
  colours(cloth: string, letters: string): void {
    this.shown.style.background = cloth;
    this.shown.style.color = letters;
  }

  step(delta: number): void {
    this.at = (this.at + delta + this.buttons.length) % this.buttons.length;
  }

  get centred(): HTMLElement {
    return this.buttons[this.at]!;
  }

  dispose(): void {}

  private show(): void {
    this.shown.textContent = String(this.typed.number);
    // A number does not begin with 0.
    this.buttons[9]!.setAttribute('aria-disabled', String(!typeDigit(this.typed, 0)));
  }
}
