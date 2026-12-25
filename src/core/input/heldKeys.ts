export interface HeldKeys {
  /** The codes that are down. */
  readonly held: ReadonlySet<string>;
  /** Is any of these down? */
  any(codes: ReadonlySet<string>): boolean;
  dispose(): void;
}

export interface HeldKeysOptions {
  /** Which keys are kept from the page (the arrows scroll it); the arrows, if it does not say. */
  readonly keeps?: (code: string) => boolean;
  /** A key went down, once a press. */
  readonly pressed?: (code: string) => void;
  /** The window has gone: everything is let go. */
  readonly letGo?: () => void;
}

const isArrow = (code: string): boolean => code.startsWith('Arrow');

/** **Which keys are down**, for a game with keys of its own. A window that loses focus lets go of them all. */
export function createHeldKeys({ keeps = isArrow, pressed, letGo }: HeldKeysOptions = {}): HeldKeys {
  const held = new Set<string>();
  const onKeyDown = (event: KeyboardEvent): void => {
    if (keeps(event.code)) event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    pressed?.(event.code);
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    held.delete(event.code);
  };
  const onBlur = (): void => {
    held.clear();
    letGo?.();
  };
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onBlur);
  return {
    held,
    any(codes): boolean {
      for (const code of held) if (codes.has(code)) return true;
      return false;
    },
    dispose(): void {
      held.clear();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
    },
  };
}
