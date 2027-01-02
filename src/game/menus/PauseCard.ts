import '../../ui/pauseCard.css';
import { iconSvg } from '../../core/icons';
import { playerColourCss } from '../session/playerColours';

/**
 * **Who stopped the park**, with two players: a card in the middle of the
 * screen, over both halves, in the colour of the child whose pause button it
 * was (Jim, 1 Jan 2027: the real pause *"shows who paused"*). Either child's
 * pause button carries on.
 *
 * Built only with two players. Written to only when who paused changes.
 */
export class PauseCard {
  private readonly root = document.createElement('div');
  private readonly words = document.createElement('span');
  private shownFor = '';

  constructor(container: HTMLElement) {
    this.root.className = 'pause-card';
    this.root.hidden = true;
    this.root.setAttribute('role', 'status');
    const icon = document.createElement('span');
    icon.className = 'emoji';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = iconSvg('pause');
    const text = document.createElement('span');
    const hint = document.createElement('span');
    hint.className = 'pause-card__hint';
    hint.textContent = 'Press pause again to carry on';
    text.append(this.words, hint);
    this.root.append(icon, text);
    container.append(this.root);
  }

  /** Each frame: player `by` (0 is player one) called `name` stopped the park; -1 for nobody. */
  show(by: number, name: string): void {
    const now = by < 0 ? '' : `${by}:${name}`;
    if (now === this.shownFor) return;
    this.shownFor = now;
    this.root.hidden = by < 0;
    if (by < 0) return;
    this.words.textContent = `${name || `Player ${by + 1}`} paused the park`;
    this.root.style.setProperty('--pause-colour', playerColourCss(by));
  }

  dispose(): void {
    this.root.remove();
  }
}
