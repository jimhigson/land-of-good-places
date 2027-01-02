import './padLost.css';
import { iconSvg } from '../core/icons';
import { markParkPress } from '../core/input/parkPress';

/**
 * **"Whose controller has gone to sleep"**: the card over the stopped park
 * when a child's controller goes away while she is playing with it
 * (`game/session/padWatch.ts` has the rule, `game/hud/PlayerHalves.ts` shows
 * this). Made only with two players.
 *
 * It says whose in her own words and colour, and how to get it back. The
 * button carries on without it, for a child with something else to play
 * with, and so that the other child is never kept waiting: the controller
 * is still hers the moment it wakes.
 */
export class PadLostCard {
  private readonly root: HTMLElement;
  private readonly whose: HTMLElement;
  private shownFor = '';

  constructor(container: HTMLElement, carryOn: () => void) {
    const root = document.createElement('div');
    root.className = 'pad-lost';
    root.hidden = true;
    markParkPress(root);
    root.setAttribute('role', 'alertdialog');

    const card = document.createElement('div');
    card.className = 'pad-lost__card';
    const picture = document.createElement('span');
    picture.className = 'pad-lost__picture emoji';
    picture.innerHTML = iconSvg('pad');
    this.whose = document.createElement('h2');
    this.whose.className = 'pad-lost__whose';
    const how = document.createElement('p');
    how.className = 'pad-lost__how';
    how.textContent = 'Press a button on it to wake it up!';
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'pad-lost__go';
    go.textContent = 'Play without it';
    go.addEventListener('click', carryOn);

    card.append(picture, this.whose, how, go);
    root.append(card);
    container.append(root);
    this.root = root;
  }

  get shown(): boolean {
    return !this.root.hidden;
  }

  /** Up, for the child called `name`, in her `colour`. Free while it already says so. */
  show(name: string, colour: string): void {
    const key = `${name}|${colour}`;
    if (key === this.shownFor && !this.root.hidden) return;
    this.shownFor = key;
    this.whose.textContent = `${name}’s controller has gone to sleep`;
    this.root.style.setProperty('--pad-lost-colour', colour);
    this.root.hidden = false;
  }

  hide(): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
  }

  dispose(): void {
    this.root.remove();
  }
}
