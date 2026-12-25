import { answerTiltQuestion } from '../core/input/deviceOrientationLook';
import { screens } from '../core/input/Screens';

/**
 * **"Look around by moving your phone?"** An iPhone hands over its tilt only
 * after a tap that agrees, so she is asked once, on her first ride with a view
 * to look round, and the answer is kept. The ride goes on behind it.
 */
export function askAboutTilt(over: HTMLElement): void {
  const root = document.createElement('div');
  root.className = 'tilt-question';
  root.setAttribute('role', 'dialog');
  const words = document.createElement('p');
  words.textContent = 'Look around by moving your phone?';
  const shut = (yes: boolean): void => {
    answerTiltQuestion(yes);
    remove();
    root.remove();
  };
  const button = (label: string, yes: boolean): HTMLButtonElement => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'shop-buy';
    element.textContent = label;
    element.addEventListener('click', () => shut(yes));
    return element;
  };
  root.append(words, button('Yes please!', true), button('No, with my finger', false));
  const remove = screens.add({ name: 'tiltQuestion', root, isOpen: () => root.isConnected, back: () => shut(false) });
  over.append(root);
}
