import type { KeebControls } from './controls';
import { ABILITY, type Ability } from './abilities';
import { iconSvg, type IconName } from '../../core/icons';
import { thingIcon } from '../../ui/thingIcon';
import { BERRY_THING } from './props';

/**
 * Keeb-Kerb's screen layer: the level and berry pills, a leave button, the
 * cards between levels, and — on a phone — the thumb buttons.
 *
 * Every size is in `rem`, which `style.css` scales with the screen and clamps
 * at both ends (GAME_DESIGN's TEXT/UI-SCALE rule); nothing is smaller than
 * `--lgp-text-min`. The thumb buttons are big enough for a six-year-old's thumb
 * on an upright iPhone and sit in the bottom corners, where thumbs already are.
 */

const STYLE_ID = 'kk-styles';

const STYLES = /* css */ `
/* The framework's "HOLD to go" pad means nothing here: this game has its own buttons. */
.mg-layer:has(.kk-hud) .mg-hold { display: none; }

.kk-hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  font-family: var(--lgp-font);
  color: var(--lgp-ink);
  user-select: none;
  -webkit-user-select: none;
}
.kk-top {
  position: absolute;
  top: calc(0.75rem + env(safe-area-inset-top));
  left: calc(0.75rem + env(safe-area-inset-left));
  right: calc(0.75rem + env(safe-area-inset-right));
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
}
.kk-pill {
  flex: 0 0 auto;
  padding: 0.35rem 0.85rem;
  border-radius: 999px;
  background: #fff6eae6;
  box-shadow: var(--lgp-shadow);
  font-size: var(--lgp-text-min);
  font-weight: 800;
  white-space: nowrap;
}
/* On a narrow phone the level's name gives way, with an ellipsis, before ✕
   is ever squeezed or pushed off the edge (check:keeb-kerb-browser, 320 wide). */
.kk-top > .kk-pill:first-child { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.kk-berries { display: inline-flex; align-items: center; gap: 0.35rem; }
.kk-berries .thing-icon { font-size: 1.25em; line-height: 1; }
.kk-spacer { flex: 1 1 auto; }
.kk-leave {
  flex: 0 0 auto;
  pointer-events: auto;
  border: none;
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 50%;
  background: #fff6eae6;
  box-shadow: var(--lgp-shadow);
  font-size: var(--lgp-text-lg);
  font-weight: 800;
  color: var(--lgp-ink);
  font-family: inherit;
  cursor: pointer;
  touch-action: none;
}

.kk-centre {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  pointer-events: none;
}
.kk-card {
  pointer-events: auto;
  max-width: min(32rem, 92vw);
  padding: 1.1rem 1.6rem 1.3rem;
  border-radius: 1.6rem;
  background: #fff6eaf2;
  box-shadow: 0 0.5rem 0 rgba(74, 58, 82, 0.18);
  text-align: center;
  animation: kk-pop 280ms cubic-bezier(0.25, 1.4, 0.5, 1) both;
  cursor: pointer;
  touch-action: none;
}
.kk-card h1 { margin: 0 0 0.3rem; font-size: 2rem; line-height: 1.1; }
/* ---- the pad's pause menu: over everything, the game held still behind it */
.kk-pause-layer { background: rgba(74, 58, 82, 0.35); z-index: 5; }
.kk-pause { cursor: default; }
.kk-pause .kk-pause-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  margin: 0.6rem 0 0;
  font-size: var(--lgp-text-xl);
  font-weight: 800;
}
.kk-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.4rem;
  height: 2.4rem;
  padding: 0 0.5rem;
  border-radius: 999px;
  color: #fff;
  font-size: var(--lgp-text-lg);
  font-weight: 900;
  box-shadow: 0 0.2rem 0 rgba(74, 58, 82, 0.25);
}
.kk-glyph--a { background: #3fae5a; }
.kk-glyph--b { background: #e0464e; }
.kk-glyph--start { background: #6b6475; border-radius: 0.8rem; font-size: var(--lgp-text-md); }
.kk-card h2 { margin: 0.2rem 0; font-size: var(--lgp-text-xl); }
.kk-card p { margin: 0.35rem 0; font-size: var(--lgp-text-md); }
.kk-card .kk-go {
  display: inline-block;
  margin-top: 0.6rem;
  padding: 0.5rem 1.3rem;
  border-radius: 999px;
  background: #ffd166;
  box-shadow: 0 0.3rem 0 rgba(74, 58, 82, 0.2);
  font-size: var(--lgp-text-lg);
  font-weight: 800;
}
.kk-picker { display: flex; align-items: center; justify-content: center; gap: 0.6rem; }
.kk-picker button {
  pointer-events: auto;
  border: none;
  width: 2.8rem;
  height: 2.8rem;
  border-radius: 50%;
  background: #c9a9ff;
  color: #fff;
  font-size: var(--lgp-text-lg);
  font-weight: 800;
  font-family: inherit;
  touch-action: none;
}
.kk-picker button[disabled] { opacity: 0.3; }

.kk-toast {
  position: absolute;
  left: 50%;
  top: 22%;
  transform: translateX(-50%);
  /* One line where it fits; wrapped, centred, inside the screen where it does
     not (a power's tip on a 390 px phone). max-content keeps it one line
     rather than the half-width an absolute box at left: 50% would shrink to. */
  width: max-content;
  max-width: calc(100% - 2rem - env(safe-area-inset-left) - env(safe-area-inset-right));
  box-sizing: border-box;
  padding: 0.5rem 1.3rem;
  border-radius: 1.4rem;
  background: #ffd166;
  box-shadow: 0 0.3rem 0 rgba(74, 58, 82, 0.2);
  font-size: var(--lgp-text-lg);
  font-weight: 800;
  line-height: 1.2;
  text-align: center;
  white-space: normal;
  overflow-wrap: break-word;
  animation: kk-pop 240ms cubic-bezier(0.25, 1.4, 0.5, 1) both;
}

/* The bottom row: the power badge on the left, the keyboard hint centred in
   whatever room it leaves (wrapping on a narrow window), so the two can never
   cover each other however wide the badge's words are (check:keeb-kerb-browser).
   On a phone the row rises over the walking pad and holds only the badge. */
.kk-bottom {
  position: absolute;
  left: calc(0.9rem + env(safe-area-inset-left));
  right: calc(0.8rem + env(safe-area-inset-right));
  bottom: calc(0.9rem + env(safe-area-inset-bottom));
  display: flex;
  align-items: flex-end;
  gap: 0.8rem;
  pointer-events: none;
}
.kk-hud[data-touch='true'] .kk-bottom { bottom: calc(8.8rem + env(safe-area-inset-bottom)); }
.kk-hint {
  flex: 0 1 auto;
  min-width: 0;
  margin: 0 auto;
  padding: 0.4rem 1rem;
  border-radius: 1.2rem;
  background: #fff6eacc;
  font-size: var(--lgp-text-min);
  font-weight: 700;
  text-align: center;
}
.kk-hud[data-touch='true'] .kk-hint { display: none; }
/* A gamepad is connected: no key hint, and (setTouch(false)) no thumb buttons. */
.kk-hud[data-pad='true'] .kk-hint { display: none; }

/* ---- thumb buttons */
.kk-thumbs { display: none; }
.kk-hud[data-touch='true'] .kk-thumbs { display: block; }
.kk-pad {
  position: absolute;
  left: calc(0.9rem + env(safe-area-inset-left));
  bottom: calc(1.1rem + env(safe-area-inset-bottom));
  /* Never wider than 40% of the screen, so on an upright phone it stays clear
     of the Inhale button in the other corner (check:keeb-kerb-browser). */
  width: min(8.6rem, 40vw);
  height: 6.9rem;
  /* Left and right on top, and down across the bottom: Down swallows what she holds. */
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 4.2rem 2.3rem;
  gap: 0.4rem;
  pointer-events: auto;
  touch-action: none;
}
.kk-arrow-down {
  grid-column: 1 / 3;
  font-size: var(--lgp-text-md) !important;
  gap: 0.3rem;
  opacity: 0.6;
}
.kk-arrow-down .kk-gulp-word { display: none; }
/* Something in her cheeks: ▼ lights up in its colour and says what it does. */
.kk-hud[data-full='true'] .kk-arrow-down {
  opacity: 1;
  background: var(--kk-gulp, #ffb3c9);
  animation: kk-gulp-pulse 700ms ease-in-out infinite alternate;
}
.kk-hud[data-full='true'] .kk-arrow-down .kk-gulp-word { display: inline; }
.kk-pad[data-down='true'] .kk-arrow-down { transform: translateY(0.2rem); }
@keyframes kk-gulp-pulse {
  from { box-shadow: 0 0.3rem 0 rgba(74, 58, 82, 0.2); }
  to { box-shadow: 0 0.3rem 0 rgba(74, 58, 82, 0.2), 0 0 0 0.3rem #ffffffb0; }
}
.kk-arrow {
  border-radius: 1.4rem;
  background: #fff6eacc;
  box-shadow: 0 0.3rem 0 rgba(74, 58, 82, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 2rem;
  font-weight: 800;
  transition: transform 80ms ease, background 80ms ease;
}
.kk-pad[data-left='true'] .kk-arrow-left,
.kk-pad[data-right='true'] .kk-arrow-right { background: #7fe3c0; transform: translateY(0.2rem); }
.kk-button {
  position: absolute;
  border-radius: 50%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  touch-action: none;
  box-shadow: 0 0.35rem 0 rgba(74, 58, 82, 0.22);
  font-weight: 800;
  font-size: var(--lgp-text-min);
  line-height: 1;
  transition: transform 80ms ease;
}
.kk-button .kk-icon { font-size: 1.6rem; margin-bottom: 0.1rem; }
.kk-button[data-held='true'] { transform: translateY(0.22rem) scale(0.97); }
.kk-jump {
  right: calc(0.9rem + env(safe-area-inset-right));
  bottom: calc(1.1rem + env(safe-area-inset-bottom));
  width: 4.9rem;
  height: 4.9rem;
  background: #ffd166;
}
.kk-action {
  right: calc(5.9rem + env(safe-area-inset-right));
  bottom: calc(3.6rem + env(safe-area-inset-bottom));
  width: 4.2rem;
  height: 4.2rem;
  background: #87c9ff;
}
/* The smallest phones (320 wide): a little smaller and closer, so Inhale
   clears the walking pad (check:keeb-kerb-browser). */
@media (max-width: 359px) {
  .kk-pad { width: min(8.6rem, 38vw); }
  .kk-jump { width: 4.2rem; height: 4.2rem; right: calc(0.6rem + env(safe-area-inset-right)); }
  .kk-action { width: 3.6rem; height: 3.6rem; right: calc(4.9rem + env(safe-area-inset-right)); }
}

/* ---- the copy ability, bottom left: above the walking pad on a phone */
.kk-power {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.35rem 1rem 0.35rem 0.35rem;
  border-radius: 999px;
  background: #fff6eae6;
  box-shadow: var(--lgp-shadow);
  pointer-events: auto;
  touch-action: none;
  cursor: pointer;
}
/* On a phone it is the drop button, sat over the walking pad and never wider
   than it, so it stays clear of Inhale (check:keeb-kerb-browser). */
.kk-hud[data-touch='true'] .kk-power {
  max-width: min(8.6rem, 40vw);
  box-sizing: border-box;
  padding-right: 0.8rem;
}
.kk-hud[data-touch='true'] .kk-power-how { display: none; }
.kk-power-icon {
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  background: var(--kk-power, #e7e0ee);
  box-shadow: inset 0 -0.2rem 0 rgba(74, 58, 82, 0.15);
}
.kk-power[data-ability='none'] .kk-power-icon { border: 0.18rem dashed #c9c3d9; background: transparent; }
/* With a power, the whole badge takes its colours: a pale wash ringed in the power's own. */
.kk-power:not([data-ability='none']) {
  background: var(--kk-power-soft);
  box-shadow: 0 0 0 0.22rem var(--kk-power), var(--lgp-shadow);
}
.kk-power-text { display: flex; flex-direction: column; line-height: 1.05; }
.kk-power-name { font-size: var(--lgp-text-md); font-weight: 800; }
.kk-power-how { font-size: var(--lgp-text-min); font-weight: 700; opacity: 0.75; }
.kk-power[data-ability='none'] .kk-power-name { opacity: 0.55; }
.kk-power[data-fresh='true'] { animation: kk-pop 320ms cubic-bezier(0.25, 1.6, 0.5, 1) both; }

@keyframes kk-pop {
  from { transform: scale(0.7); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}
.kk-toast { animation-name: kk-toast-pop; }
@keyframes kk-toast-pop {
  from { transform: translateX(-50%) scale(0.7); opacity: 0; }
  to { transform: translateX(-50%) scale(1); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .kk-card, .kk-toast { animation: none; }
}
`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLES;
  document.head.append(style);
}

/** An element holding one of the game's drawings (`core/icons.ts`), sized by its font-size. */
function drawn<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, icon: IconName): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  made.innerHTML = iconSvg(icon);
  return made;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  if (text !== undefined) made.textContent = text;
  return made;
}

export interface CardOptions {
  readonly title: string;
  readonly lines: readonly string[];
  /** The big friendly button's words. */
  readonly go: string;
  /** Show ◀ ▶ around a line, for picking a level. */
  readonly picker?: { readonly label: string; readonly canBack: boolean; readonly canForward: boolean };
  readonly heading?: 'h1' | 'h2';
}

export class KeebHud {
  readonly root = element('div', 'kk-hud');
  private readonly levelPill = element('div', 'kk-pill');
  private readonly berryPill = element('div', 'kk-pill kk-berries');
  /** The count beside the berry's own picture (`props.ts` {@link BERRY_THING}). */
  private readonly berryCount = element('span', 'kk-count');
  private readonly centre = element('div', 'kk-centre');
  /** The pad's pause menu while it is up. */
  private pause: HTMLElement | null = null;
  private readonly hint = element('div', 'kk-hint');
  private toast: HTMLElement | null = null;
  private toastTimer = 0;
  private leaveRequested = false;
  private cardPressed = false;
  private pickerStep = 0;
  /** The action button's word, which changes with what it will do. */
  private readonly actionLabel: HTMLElement;
  /** The copy-ability badge, bottom left. Tapping it drops the ability. */
  private readonly power = element('div', 'kk-power');
  private readonly powerIcon = element('div', 'kk-power-icon');
  private readonly powerName = element('span', 'kk-power-name');
  private readonly powerHow = element('span', 'kk-power-how');
  private shownAbility: Ability | null | undefined = undefined;
  /** Something in her cheeks, and what it carries. */
  private full = false;
  private mouthful: Ability | null = null;
  private touch: boolean;

  constructor(container: HTMLElement, controls: KeebControls, touch: boolean) {
    ensureStyles();
    this.touch = touch;
    this.root.dataset.touch = touch ? 'true' : 'false';

    const top = element('div', 'kk-top');
    const leave = element('button', 'kk-leave', '✕');
    leave.type = 'button';
    leave.setAttribute('aria-label', 'Leave the game');
    leave.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.leaveRequested = true;
    });
    // A berry as the levels draw it, the emoji only without WebGL.
    this.berryPill.append(thingIcon(BERRY_THING, 'berry'), this.berryCount);
    top.append(this.levelPill, this.berryPill, element('div', 'kk-spacer'), leave);

    this.hint.textContent = '← → walk · Space jump, again to float · X inhale, then X spit or ↓ swallow · Q drop a power';

    const thumbs = element('div', 'kk-thumbs');
    const pad = element('div', 'kk-pad');
    pad.dataset.role = 'pad';
    const down = element('div', 'kk-arrow kk-arrow-down');
    down.dataset.dir = 'down';
    down.append(element('span', '', '▼'), element('span', 'kk-gulp-word', 'Gulp!'));
    pad.append(drawn('div', 'kk-arrow kk-arrow-left', 'left'), drawn('div', 'kk-arrow kk-arrow-right', 'right'), down);
    const jump = element('div', 'kk-button kk-jump');
    jump.dataset.role = 'jump';
    jump.append(drawn('span', 'kk-icon', 'hop'), element('span', '', 'Jump'));
    const action = element('div', 'kk-button kk-action');
    action.dataset.role = 'action';
    action.append(drawn('span', 'kk-icon', 'swirl'), element('span', '', 'Inhale'));
    thumbs.append(pad, action, jump);
    controls.attachPad(pad);
    controls.attachButton(jump, 'jump');
    controls.attachButton(action, 'action');
    this.actionLabel = action.lastElementChild as HTMLElement;

    this.power.dataset.role = 'power';
    const text = element('div', 'kk-power-text');
    text.append(this.powerName, this.powerHow);
    this.power.append(this.powerIcon, text);
    controls.attachButton(this.power, 'drop');
    this.setAbility(null);

    const bottom = element('div', 'kk-bottom');
    bottom.append(this.power, this.hint);
    this.root.append(top, this.centre, bottom, thumbs);
    container.append(this.root);
  }

  /** The badge bottom left: which copy ability she has, and how to drop it. */
  setAbility(ability: Ability | null): void {
    if (ability === this.shownAbility) return;
    const fresh = this.shownAbility !== undefined && ability !== null;
    this.shownAbility = ability;
    this.power.dataset.ability = ability ?? 'none';
    if (ability) {
      const info = ABILITY[ability];
      this.powerIcon.innerHTML = iconSvg(info.icon);
      this.power.style.setProperty('--kk-power', `#${info.colour.toString(16).padStart(6, '0')}`);
      this.power.style.setProperty('--kk-power-soft', `#${info.accent.toString(16).padStart(6, '0')}`);
      this.powerName.textContent = info.name;
    } else {
      this.powerIcon.textContent = '';
      this.power.style.removeProperty('--kk-power');
      this.power.style.removeProperty('--kk-power-soft');
      this.powerName.textContent = 'No power';
    }
    this.renderHow();
    // Replay the pop on each new power.
    this.power.dataset.fresh = 'false';
    if (fresh) {
      void this.power.offsetWidth;
      this.power.dataset.fresh = 'true';
    }
  }

  private renderHow(): void {
    const ability = this.shownAbility ?? null;
    let how: string;
    if (this.full) how = this.mouthful ? `↓ swallow for ${ABILITY[this.mouthful].name}!` : '↓ swallow · X spit';
    else if (ability) how = this.touch ? 'tap here to drop' : 'Q to drop';
    else how = 'eat a friend in a hat!';
    if (this.powerHow.textContent !== how) this.powerHow.textContent = how;
  }

  /** Something in her cheeks (`full`), and the ability it carries: ▼ lights up to say Down swallows it. */
  setMouthful(full: boolean, mouthful: Ability | null): void {
    if (full === this.full && mouthful === this.mouthful) return;
    this.full = full;
    this.mouthful = mouthful;
    this.root.dataset.full = full ? 'true' : 'false';
    if (full && mouthful) this.root.style.setProperty('--kk-gulp', `#${ABILITY[mouthful].colour.toString(16).padStart(6, '0')}`);
    else this.root.style.removeProperty('--kk-gulp');
    this.renderHow();
  }

  /** A gamepad is connected (the key hint hides; the game hides the thumb buttons through {@link setTouch}). */
  setPad(connected: boolean): void {
    const value = connected ? 'true' : 'false';
    if (this.root.dataset.pad !== value) this.root.dataset.pad = value;
  }

  /** Shows the thumb buttons (a finger turned up on a machine that said it had none), or hides them. */
  setTouch(touch: boolean): void {
    const value = touch ? 'true' : 'false';
    if (this.root.dataset.touch !== value) this.root.dataset.touch = value;
    if (touch !== this.touch) {
      this.touch = touch;
      this.renderHow();
    }
  }

  setLevel(index: number, name: string): void {
    this.levelPill.textContent = `${index + 1} · ${name}`;
  }

  setBerries(count: number): void {
    const text = String(count);
    if (this.berryCount.textContent !== text) this.berryCount.textContent = text;
  }

  /** The action button says what it will do: inhale, or spit the star she is holding. */
  setActionWord(word: string): void {
    if (this.actionLabel.textContent !== word) this.actionLabel.textContent = word;
  }

  showCard(options: CardOptions): void {
    this.centre.replaceChildren();
    const card = element('div', 'kk-card');
    card.dataset.card = 'true';
    card.append(element(options.heading ?? 'h1', '', options.title));
    for (const line of options.lines) card.append(element('p', '', line));
    if (options.picker) {
      const picker = element('div', 'kk-picker');
      const back = drawn('button', '', 'left');
      back.type = 'button';
      back.disabled = !options.picker.canBack;
      const forward = drawn('button', '', 'right');
      forward.type = 'button';
      forward.disabled = !options.picker.canForward;
      for (const [button, step] of [
        [back, -1],
        [forward, 1],
      ] as const) {
        button.addEventListener('pointerdown', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.pickerStep = step;
        });
      }
      picker.append(back, element('h2', '', options.picker.label), forward);
      card.append(picker);
    }
    card.append(element('div', 'kk-go', options.go));
    card.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.cardPressed = true;
    });
    this.centre.append(card);
    this.cardPressed = false;
  }

  /** The pad's pause menu: Resume (A or Start) and Quit (B), with the pad's own button glyphs. */
  showPause(): void {
    if (this.pause) return;
    const layer = element('div', 'kk-centre kk-pause-layer');
    const card = element('div', 'kk-card kk-pause');
    card.append(element('h1', '', 'Paused'));
    const row = (glyphs: readonly [string, string][], word: string): HTMLElement => {
      const line = element('div', 'kk-pause-row');
      glyphs.forEach(([cls, label], i) => {
        if (i > 0) line.append(element('span', '', 'or'));
        line.append(element('span', `kk-glyph ${cls}`, label));
      });
      line.append(element('span', '', word));
      return line;
    };
    card.append(row([['kk-glyph--a', 'A'], ['kk-glyph--start', 'Start']], 'Resume'), row([['kk-glyph--b', 'B']], 'Quit'));
    layer.append(card);
    this.root.append(layer);
    this.pause = layer;
  }

  hidePause(): void {
    this.pause?.remove();
    this.pause = null;
  }

  hideCard(): void {
    this.centre.replaceChildren();
    this.cardPressed = false;
  }

  /** True once after the card was tapped. */
  takeCardPress(): boolean {
    const pressed = this.cardPressed;
    this.cardPressed = false;
    return pressed;
  }

  takePickerStep(): number {
    const step = this.pickerStep;
    this.pickerStep = 0;
    return step;
  }

  takeLeave(): boolean {
    const requested = this.leaveRequested;
    this.leaveRequested = false;
    return requested;
  }

  /** A short cheerful shout: "Checkpoint!", "Whoops!". */
  say(text: string, seconds = 1.4): void {
    this.toast?.remove();
    this.toast = element('div', 'kk-toast', text);
    this.root.append(this.toast);
    this.toastTimer = seconds;
  }

  update(dt: number): void {
    if (this.toast && (this.toastTimer -= dt) <= 0) {
      this.toast.remove();
      this.toast = null;
    }
  }

  dispose(): void {
    this.root.remove();
  }
}
