import { drawingSvg } from '../../core/icons';
import { screens, type Screens } from '../../core/input/Screens';
import { setDataFlag } from '../../ui/dataFlag';
import { keepMouseOut, sayMouseOut } from '../../ui/mouseIsHers';
import { PLACE_PICTURES } from './placePictures';
import { SKY_PLACES, type SkyPlaceId } from './skyPlaces';

/** What she can press. */
export interface WhereFromActions {
  here(): void;
  place(id: SkyPlaceId): void;
  leave(): void;
}

type Asking = 'where' | 'finding' | 'places';

/**
 * **Whose sky?** — asked before the show: "Where I am" or "Somewhere else", and
 * then the places, each a picture. Each is a screen of plain
 * buttons (`core/input/Screens.ts`), so every device works them.
 *
 * One a child who is asked: player one's is a screen of the page's; another
 * child's is one of her own (`ActorScreen.buttons`), worked by her own
 * controls and by no mouse.
 */
export class WhereFrom {
  private readonly root = document.createElement('div');
  private readonly unlisten: (() => void)[] = [];
  private asking: Asking | null = null;
  /** Which she chose last: where the outline starts next time. Forgotten when the game is closed. */
  private last: 'here' | SkyPlaceId = 'here';
  private readonly buttons: Screens;
  /** Where it was first put: the page's root. */
  private readonly home: HTMLElement;

  constructor(uiRoot: HTMLElement, actions: WhereFromActions, buttons: Screens = screens) {
    this.home = uiRoot;
    this.buttons = buttons;
    this.root.className = 'star-from';
    this.root.dataset.show = 'false';
    const here = pictureButton(PLACE_PICTURES.here, 'Where I am', 'star-from-big');
    const else_ = pictureButton(PLACE_PICTURES.world, 'Somewhere else', 'star-from-big');
    const places = Object.entries(SKY_PLACES).map(([id, { name }]) => {
      const button = pictureButton(PLACE_PICTURES[id as SkyPlaceId], name, 'star-from-place');
      button.addEventListener('click', () => {
        this.last = id as SkyPlaceId;
        actions.place(id as SkyPlaceId);
      });
      return [id, button] as const;
    });
    here.addEventListener('click', () => {
      this.last = 'here';
      actions.here();
    });
    else_.addEventListener('click', () => this.ask('places'));
    const wait = document.createElement('p');
    wait.textContent = 'Finding your stars...';
    const pictures = Object.fromEntries(places) as Record<SkyPlaceId, HTMLButtonElement>;
    this.panel('where', 'Whose sky shall we see?', [here, else_], actions.leave, () => (this.last === 'here' ? here : else_));
    this.panel('finding', 'Looking up', [wait], actions.leave, () => null);
    this.panel('places', 'Pick a place', places.map(([, button]) => button), () => this.ask('where'), () => (this.last === 'here' ? null : pictures[this.last]));
    uiRoot.append(this.root);
    const hers = buttons !== screens;
    this.unlisten.push(keepMouseOut(this.root, () => hers));
    sayMouseOut(this.root, hers);
  }

  /** Into `pane`, the half of the child who is asked, or back to the page's root with null. */
  moveTo(pane: HTMLElement | null): void {
    const to = pane ?? this.home;
    if (this.root.parentElement !== to) to.append(this.root);
  }

  get open(): boolean {
    return this.asking !== null;
  }

  ask(what: Asking | null): void {
    if (what === this.asking) return;
    this.asking = what;
    if (what) this.root.dataset.asking = what;
    setDataFlag(this.root, 'show', what ? 'true' : 'false');
  }

  dispose(): void {
    for (const stop of this.unlisten) stop();
    this.root.remove();
  }

  private panel(what: Asking, title: string, things: readonly HTMLElement[], back: () => void, start: () => HTMLElement | null): void {
    const panel = document.createElement('div');
    panel.className = 'star-from-panel';
    panel.dataset.asks = what;
    const heading = document.createElement('h2');
    heading.textContent = title;
    const row = document.createElement('div');
    row.className = 'star-from-row';
    row.append(...things);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'shop-close star-show-close';
    close.textContent = '✕';
    close.setAttribute('aria-label', what === 'places' ? 'Back' : 'Leave the show');
    close.addEventListener('click', back);
    panel.append(heading, row, close);
    this.root.append(panel);
    this.unlisten.push(this.buttons.add({ name: `starFrom:${what}`, root: panel, isOpen: () => this.asking === what, back, start, eager: true }));
  }
}

function pictureButton(picture: string, words: string, className: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `star-show-btn ${className}`;
  const art = document.createElement('span');
  art.className = 'star-from-picture';
  art.innerHTML = drawingSvg(picture);
  const name = document.createElement('span');
  name.textContent = words;
  button.append(art, name);
  return button;
}
