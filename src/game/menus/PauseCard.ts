import '../../ui/pauseCard.css';
import { iconSvg } from '../../core/icons';
import { markParkPress } from '../../core/input/parkPress';
import { isTouchDevice } from '../../core/device';
import type { HintDevice } from '../../ui/useKey';
import { fingersAreHers, type PlayerDevices } from '../session/deviceSplit';
import { OFFER_KEYBOARD, OFFER_TOUCH } from '../session/otherDevice';
import { playerColourCss } from '../session/playerColours';
import { PAUSE_PAD_LABEL } from './pausePresses';

/** What of a child the card reads: her name, and what she is playing with just now. */
export interface PausedChild {
  readonly index: number;
  readonly devices: PlayerDevices;
  /** Which of her devices' buttons her hints name; none for a mouse or a finger (`ui/useKey.ts`). */
  readonly hint: HintDevice;
  readonly store: { get(): { readonly player: { readonly name: string } } };
}

/** How one child carries on: by a button of her own, or by the button on the card. */
export type CarryOnBy = 'keyboard' | 'gamepad' | 'click' | 'tap';

/**
 * **How this child carries on, in her own device's words.** Her keyboard's
 * Escape or her pad's RB while that is what she is using; the button on the
 * card for a mouse ("click") or a finger ("tap"). A pad child whose pad is
 * not in her hands (asleep, or never woken) is told its button all the same:
 * it is the only thing she has.
 */
export function carryOnBy(child: Pick<PausedChild, 'devices' | 'hint'>, touch: boolean): CarryOnBy {
  if (child.hint !== 'none') return child.hint;
  if (child.devices.mouse && !(touch && fingersAreHers(child.devices) && child.devices.gamepad === false && !child.devices.keyboard)) return 'click';
  if (touch && fingersAreHers(child.devices)) return 'tap';
  if (child.devices.gamepad !== false) return 'gamepad';
  return child.devices.keyboard ? 'keyboard' : 'click';
}

interface Row {
  readonly root: HTMLElement;
  readonly name: HTMLElement;
  readonly how: HTMLElement;
  readonly go: HTMLButtonElement;
  /** What a child whose controller has gone can play with instead: each a button. */
  readonly keyboard: HTMLButtonElement;
  readonly glass: HTMLButtonElement;
  shows: string;
}

/**
 * **Who stopped the park, and how each child carries on**, with two players:
 * a card in the middle of the screen, over both halves, trimmed in the colour
 * of the child whose pause it was (Jim, 1 Jan 2027: the real pause *"shows
 * who paused"*; 2 Jan: *"how each child carries on, in her own device's
 * words"*). A line for each child, in her colour: "press Esc", "press RB", or
 * a button of her own on the card to click or tap.
 *
 * **A child whose controller is all she has, and it has gone**, is told so on
 * her line, with a button for each thing she can be given instead (the
 * keyboard, her half of the glass: `session/otherDevice.ts`). Any child may
 * press them for her.
 *
 * It lies over the whole page while it is up: nothing under it can be
 * pressed, so a panel one child has open stays exactly as it was.
 *
 * Built only with two players. Written to only when what it says changes.
 */
export class PauseCard {
  private readonly root = document.createElement('div');
  private readonly card = document.createElement('div');
  private readonly words = document.createElement('span');
  private readonly rows: Row[] = [];
  private readonly list = document.createElement('div');
  private readonly press: (index: number) => void;
  private readonly give: (index: number, offer: number) => void;
  private readonly touch = isTouchDevice();
  private shownBy = -1;

  /** `press`: player `index`'s button on the card was pressed (`realPause.press`). `give`: she is to have what that button offers. */
  constructor(container: HTMLElement, press: (index: number) => void = () => {}, give: (index: number, offer: number) => void = () => {}) {
    this.press = press;
    this.give = give;
    this.root.className = 'pause-layer';
    this.root.hidden = true;
    markParkPress(this.root);
    this.card.className = 'pause-card';
    this.card.setAttribute('role', 'status');
    const head = document.createElement('div');
    head.className = 'pause-card__who';
    const icon = document.createElement('span');
    icon.className = 'emoji';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = iconSvg('pause');
    head.append(icon, this.words);
    this.list.className = 'pause-card__ways';
    this.card.append(head, this.list);
    this.root.append(this.card);
    container.append(this.root);
  }

  /** Whether a press on `target` is on the card or the layer under it: the park's own taps leave it alone. */
  holds(target: EventTarget | null): boolean {
    return !this.root.hidden && target instanceof Node && this.root.contains(target);
  }

  /**
   * Each frame: player `by` (0 is player one) stopped the park, -1 for nobody; `children` are all who are playing.
   * `offers`: what player `index` could be given in place of a controller that has gone, as bits, 0 for nothing.
   */
  show(by: number, children: readonly PausedChild[], offers: (index: number) => number = () => 0): void {
    if (by < 0) {
      if (this.shownBy < 0) return;
      this.shownBy = -1;
      this.root.hidden = true;
      return;
    }
    if (by !== this.shownBy) {
      this.shownBy = by;
      this.root.hidden = false;
      this.card.style.setProperty('--pause-colour', playerColourCss(by));
    }
    const who = `${nameOf(children[by], by)} paused the park`;
    if (this.words.textContent !== who) this.words.textContent = who;
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i]!;
      const row = this.rows[i] ?? this.addRow(child.index);
      const way = carryOnBy(child, this.touch);
      const name = nameOf(child, child.index);
      const offer = offers(child.index);
      const shows = `${name}|${way}|${offer}`;
      if (shows === row.shows) continue;
      row.shows = shows;
      row.name.textContent = name;
      row.root.dataset.way = way;
      row.keyboard.hidden = (offer & OFFER_KEYBOARD) === 0;
      row.glass.hidden = (offer & OFFER_TOUCH) === 0;
      if (offer !== 0) {
        // Her controller is all she has and it has gone: what she can play with instead.
        row.how.textContent = 'your controller is asleep. Wake it up, or play with:';
        row.go.hidden = true;
        continue;
      }
      // The keycap shows its keyboard or its pad face by the row's own device (`style.css`, "The use-it keycap").
      row.root.dataset.input = way === 'gamepad' ? 'gamepad' : 'keyboard';
      const keyed = way === 'keyboard' || way === 'gamepad';
      row.how.innerHTML = keyed
        ? `press <kbd class="use-key"><span class="use-key__kb">Esc</span><span class="use-key__pad use-key__pad--start" aria-hidden="true">${PAUSE_PAD_LABEL}</span></kbd> to carry on`
        : `${way} to carry on`;
      // Her own button on the card as well, for a child with a mouse or the glass who is told a key: she may press either.
      row.go.hidden = keyed && !child.devices.mouse && !(this.touch && fingersAreHers(child.devices));
    }
  }

  dispose(): void {
    this.root.remove();
  }

  private addRow(index: number): Row {
    const root = document.createElement('div');
    root.className = 'pause-card__way';
    root.style.setProperty('--way-colour', playerColourCss(index));
    const name = document.createElement('span');
    name.className = 'pause-card__name';
    const how = document.createElement('span');
    how.className = 'pause-card__how';
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'pause-card__go';
    go.setAttribute('aria-label', 'Carry on');
    go.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('right')}</span>`;
    // On the way down, as every game button is; and never a tap on the park behind it.
    go.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.press(index);
    });
    const offer = (words: string, icon: 'keyboard' | 'hand', what: number): HTMLButtonElement => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pause-card__give';
      button.hidden = true;
      button.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg(icon)}</span><span>${words}</span>`;
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.give(index, what);
      });
      return button;
    };
    const keyboard = offer('the keyboard', 'keyboard', OFFER_KEYBOARD);
    const glass = offer('the screen', 'hand', OFFER_TOUCH);
    root.append(name, how, keyboard, glass, go);
    this.list.append(root);
    const row: Row = { root, name, how, go, keyboard, glass, shows: '' };
    this.rows.push(row);
    return row;
  }
}

function nameOf(child: PausedChild | undefined, index: number): string {
  return child?.store.get().player.name.trim() || `Player ${index + 1}`;
}
