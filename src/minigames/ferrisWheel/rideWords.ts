import type { HintDevice } from '../../ui/useKey';
import { BACK_TO_THE_PARK, hintWords } from '../hintWords';

/**
 * **The wheel's words about what to press, for whoever is in the car.** With
 * one player they are what they always were (`devices` empty). With two, a
 * car names only its own riders' buttons, and a mouse player is shown no key
 * (Jim, 1 Jan 2027: hints "appropriate to them"); two in one car are told
 * both, once each.
 */
export interface RideWords {
  readonly look: string;
  wave(who: string): string;
  readonly back: string;
}

type Hand = 'mouse' | 'touch' | 'keyboard' | 'gamepad';
const LOOK: Readonly<Record<Hand, string>> = {
  mouse: 'click, then move the mouse',
  touch: 'drag',
  keyboard: 'use the arrows',
  gamepad: 'use the stick',
};
const PRESS: Readonly<Record<Hand, (who: string) => string>> = {
  mouse: (who) => `click ${who}`,
  touch: (who) => `tap ${who}`,
  keyboard: () => 'press Space',
  gamepad: () => 'press A',
};
const BACK: Readonly<Record<Hand, string>> = { mouse: 'click', touch: 'tap', keyboard: 'press Space', gamepad: 'press A' };

export function rideWords(touch: boolean, devices: readonly HintDevice[]): RideWords {
  if (devices.length === 0) {
    return {
      look: touch ? 'drag to look around!' : 'use the arrows or a stick to look around!',
      wave: (who) => (touch ? `Tap ${who}` : `Press Space or A, or click ${who}`),
      back: hintWords({ touch }, BACK_TO_THE_PARK),
    };
  }
  const hands = [...new Set(devices.map((device): Hand => (device === 'none' ? (touch ? 'touch' : 'mouse') : device)))];
  const said = (of: (hand: Hand) => string): string => hands.map(of).join(' or ');
  return {
    look: `${said((hand) => LOOK[hand])} to look around!`,
    wave: (who) => capital(said((hand) => PRESS[hand](who))),
    back: `${capital(said((hand) => BACK[hand]))} to go back to the park`,
  };
}

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
