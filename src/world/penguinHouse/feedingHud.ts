import './feedingHud.css';
import { PENGUINS, penguinHead, type PenguinLook } from '../../art/models/penguins';
import { disposeTree } from '../../art/style/materials';
import { iconEl } from '../../core/icons';
import { screens, workedBy } from '../../core/input/Screens';
import { setDataFlag } from '../../ui/dataFlag';
import { keepMouseOut, sayMouseOut } from '../../ui/mouseIsHers';
import { thingIcon } from '../../ui/thingIcon';

export interface FeedingHudActions {
  /** A tap or a click there, in normalised device coordinates. */
  throwAt(ndcX: number, ndcY: number): void;
  /** The mouse is over there, no button down. */
  pointAt(ndcX: number, ndcY: number): void;
  /** Dragged sideways, in shares of the picture's width. */
  turn(by: number): void;
  /** A stick or the arrows, -1 to 1 each way, up the picture positive. */
  steer(x: number, y: number, dt: number): void;
  /** Throws to where the ring is. */
  throwToRing(): void;
  leave(): void;
}

/** A press that moves further than this, CSS pixels, is a look round and no throw. */
const DRAG = 14;

/**
 * **What is on the screen at feeding time**: the whole picture to tap; the six
 * faces, each with a fish until it has eaten and a heart from then on; one line
 * of words; and the way out. A screen like any other (`core/input/Screens.ts`):
 * its one big button is the picture, worked by a stick or the arrows and the
 * use button.
 */
export class FeedingHud {
  private readonly root = document.createElement('div');
  private readonly picture = document.createElement('div');
  private readonly words = document.createElement('p');
  private readonly faces = new Map<string, HTMLElement>();
  private readonly unlisten: () => void;
  private readonly letMouseIn: () => void;
  private open = false;
  /** Where it was first put: the page's root, player one's. */
  private readonly home: HTMLElement;
  /** In another child's pane: hers to work with her own controls, so it is no screen of player one's. */
  private elsewhere = false;

  constructor(uiRoot: HTMLElement, actions: FeedingHudActions) {
    this.root.className = 'fish-time';
    this.root.dataset.show = 'false';
    const { picture } = this;
    picture.className = 'fish-time-picture';
    picture.tabIndex = 0;
    picture.setAttribute('role', 'button');
    picture.setAttribute('aria-label', 'Throw a fish');
    // The ring on the snow shows where: none on the glass.
    picture.dataset.noRing = 'true';
    this.listen(picture, actions);
    workedBy(picture, {
      press: () => actions.throwToRing(),
      steer: (x, y, dt) => {
        actions.steer(x, -y, dt);
        return true;
      },
    });
    const row = document.createElement('div');
    row.className = 'fish-time-faces';
    for (const look of PENGUINS) row.append(this.face(look));
    this.words.className = 'fish-time-words';
    this.words.setAttribute('role', 'status');
    const top = document.createElement('div');
    top.className = 'fish-time-top';
    top.append(row, this.words);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'shop-close fish-time-close';
    close.setAttribute('aria-label', 'Stop feeding the penguins');
    close.textContent = '✕';
    close.addEventListener('click', actions.leave);
    this.root.append(picture, top, close);
    this.home = uiRoot;
    uiRoot.append(this.root);
    // In another child's half the mouse, player one's, throws nothing and stops nothing.
    this.letMouseIn = keepMouseOut(this.root, () => this.elsewhere);
    this.unlisten = screens.add({
      name: 'penguinFeeding',
      root: this.root,
      isOpen: () => this.open && !this.elsewhere,
      back: actions.leave,
      start: () => picture,
      eager: true,
    });
  }

  private listen(picture: HTMLElement, actions: FeedingHudActions): void {
    let down: { readonly id: number; readonly x: number; readonly y: number; last: number; dragged: boolean } | null = null;
    const ndc = (event: PointerEvent): [number, number] => {
      const box = picture.getBoundingClientRect();
      return [((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2];
    };
    picture.addEventListener('pointerdown', (event) => {
      if (down || event.button !== 0) return;
      down = { id: event.pointerId, x: event.clientX, y: event.clientY, last: event.clientX, dragged: false };
      picture.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    });
    picture.addEventListener('pointermove', (event) => {
      if (!down) {
        if (event.pointerType === 'mouse') actions.pointAt(...ndc(event));
        return;
      }
      if (event.pointerId !== down.id) return;
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > DRAG) down.dragged = true;
      if (down.dragged) actions.turn((event.clientX - down.last) / Math.max(1, picture.clientWidth));
      down.last = event.clientX;
    });
    picture.addEventListener('pointerup', (event) => {
      if (event.pointerId !== down?.id) return;
      if (!down.dragged) actions.throwAt(...ndc(event));
      down = null;
    });
    picture.addEventListener('pointercancel', (event) => {
      if (event.pointerId === down?.id) down = null;
    });
    picture.addEventListener('wheel', (event) => event.preventDefault(), { passive: false });
  }

  private face(look: PenguinLook): HTMLElement {
    const face = document.createElement('span');
    face.className = 'fish-time-face';
    face.dataset.fed = 'false';
    face.title = look.name;
    const badge = document.createElement('span');
    badge.className = 'fish-time-badge';
    const [fish, heart] = [iconEl('fish'), iconEl('heart')];
    fish.classList.add('fish-time-hungry');
    heart.classList.add('fish-time-fed');
    badge.append(fish, heart);
    const build = (): { root: ReturnType<typeof penguinHead>; dispose: () => void } => {
      const root = penguinHead(look);
      return { root, dispose: () => disposeTree(root) };
    };
    face.append(thingIcon({ kind: 'model', id: `penguin:${look.id}`, build, view: { yaw: 0.25, pitch: 0.05 } }, 'penguin'), badge);
    this.faces.set(look.id, face);
    return face;
  }

  show(on: boolean): void {
    if (on === this.open) return;
    this.open = on;
    setDataFlag(this.root, 'show', on ? 'true' : 'false');
  }

  /** Into `pane`, a child's own half, or back to the page's root with null. `ownControls`: she works it with her own controls, not as a screen of player one's. */
  moveTo(pane: HTMLElement | null, ownControls = pane !== null): void {
    const to = pane ?? this.home;
    this.elsewhere = ownControls;
    sayMouseOut(this.root, ownControls);
    if (this.root.parentElement !== to) to.append(this.root);
  }

  get showing(): boolean {
    return this.open;
  }

  fed(id: string, fed: boolean): void {
    const face = this.faces.get(id);
    if (face) setDataFlag(face, 'fed', fed ? 'true' : 'false');
  }

  say(words: string): void {
    if (words !== this.words.textContent) this.words.textContent = words;
  }

  dispose(): void {
    this.unlisten();
    this.letMouseIn();
    this.root.remove();
  }
}
