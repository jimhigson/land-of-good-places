/**
 * The mini-game DOM layer: the hold control, the quit button, and a container
 * the running game fills with its own HUD.
 *
 * Why the whole screen is the button: a mini-game here is one-button by design,
 * and on a phone the most reliable button a small hand can find is "anywhere".
 * The layer therefore swallows pointer events for as long as a game is running
 * — which also has the happy side effect of covering the park's own touch
 * controls, so a thumb reaching for the hop pad presses the go button instead
 * of hopping in a park nobody can see.
 *
 * Everything here is created by this module. It deliberately does not touch
 * `src/ui/` or `src/style.css`, so a mini-game can be added without editing a
 * single line the park owns.
 */

const STYLE_ID = 'lgp-minigame-styles';

const STYLES = /* css */ `
/* While a mini-game is on, the park's own HUD fades away. Done from here with
   a data attribute and one rule rather than by reaching into ui/Hud.ts: the
   framework must be addable without the park's UI knowing it exists. */
/* Two players: the page's HUD is player one's, and the other child's own, in
   her pane, is put away only for a game of her own. */
body[data-minigame='true'] .hud-row:not(.player-pane *),
body[data-minigame='true'] .hud-bar:not(.player-pane *),
body[data-minigame='true'] .screen-controls:not(.player-pane *),
.player-pane[data-minigame='true'] .hud-row,
.player-pane[data-minigame='true'] .hud-bar,
.player-pane[data-minigame='true'] .screen-controls,
/* …and the arrow to the other child, which is about the park. */
.player-pane[data-minigame='true'] .find-arrow,
/* Two players, and player one is in a game: its cross is in her own half (.mg-quit), not the page's corner. */
body[data-minigame='true']:has(.player-pane) .leave-x:not(.player-pane *) {
  opacity: 0;
  /* visibility as well as opacity: several of the park's pills set
     pointer-events: auto on themselves, which beats the none below and leaves
     an invisible button sitting over the mini-game happily taking taps. A
     hidden element is not hit-tested at all. Held until the fade finishes on
     the way out, dropped instantly on the way back in. */
  visibility: hidden;
  pointer-events: none;
  transition: opacity 200ms ease, visibility 0s linear 200ms;
}
/* …but for the selfie button by itself, in a game that shows her: under the cross, where no game has anything of its own. */
body[data-minigame='true'] .hud-bar--selfie {
  position: absolute;
  top: calc(5.75rem + env(safe-area-inset-top));
  right: calc(1rem + env(safe-area-inset-right));
}
@media (orientation: portrait) {
  body[data-minigame='true'] .hud-bar--selfie { top: calc(14.5rem + env(safe-area-inset-top)); }
}
body[data-minigame='true'] .hud-bar--selfie,
body[data-minigame='true'] .hud-bar--selfie .hud-menu {
  opacity: 1;
  visibility: visible;
  transition: none;
}

.mg-layer {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  pointer-events: auto;
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
  font-family: var(--lgp-font, 'Trebuchet MS', sans-serif);
  color: var(--lgp-ink, #4a3a52);
  opacity: 0;
  transition: opacity 180ms ease;
}
.mg-layer[data-shown='true'] { opacity: 1; }
.mg-layer[data-shown='false'] { pointer-events: none; }
.mg-layer[data-shown='false'] .mg-quit { visibility: hidden; }
.mg-layer .mg-quit { z-index: 3; pointer-events: auto; }

.mg-content {
  position: absolute;
  inset: 0;
  padding: calc(0.875rem + env(safe-area-inset-top)) calc(0.875rem + env(safe-area-inset-right))
    calc(0.875rem + env(safe-area-inset-bottom)) calc(0.875rem + env(safe-area-inset-left));
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

/* The hold pad is a picture of the control, not the control itself — the whole
   layer is the button, so this must never eat the press. */
.mg-hold {
  position: absolute;
  left: 50%;
  bottom: calc(1.125rem + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  pointer-events: none;
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.625rem 1.25rem;
  border-radius: 999px;
  background: #fff6eae6;
  box-shadow: 0 0.3125rem 0 rgba(74, 58, 82, 0.18);
  font-size: 1.0625rem;
  font-weight: 700;
  transition: transform 90ms ease, background 120ms ease;
  z-index: 2;
}
.mg-hold[data-held='true'] {
  transform: translateX(-50%) translateY(0.25rem) scale(0.98);
  background: #ffe3f1f2;
}
.mg-hold[data-hidden='true'] { opacity: 0; }
.mg-hold .mg-hold-dot {
  width: 1.375rem;
  height: 1.375rem;
  border-radius: 50%;
  background: #ff7fb6;
  box-shadow: inset 0 -0.1875rem 0 rgba(74, 58, 82, 0.18);
}
.mg-hold[data-held='true'] .mg-hold-dot { background: #7fe3c0; }

/* ------------------------------------------------------------ race HUD bits */

.mg-toprow { display: flex; gap: 0.5rem; align-items: flex-start; }

.mg-pill {
  padding: 0.4375rem 0.9375rem;
  border-radius: 999px;
  background: #fff6eae6;
  box-shadow: 0 0.25rem 0 rgba(74, 58, 82, 0.16);
  font-size: var(--lgp-text-min);
  font-weight: 700;
  white-space: nowrap;
}
.mg-pill b { font-size: 1.1875rem; }

.mg-track {
  position: relative;
  height: 0.75rem;
  margin-top: 0.25rem;
  border-radius: 999px;
  background: #fff6eacc;
  box-shadow: inset 0 0.125rem 0 rgba(74, 58, 82, 0.12);
  flex: 1 1 auto;
  min-width: 7.5rem;
  align-self: center;
}
.mg-track .mg-pip {
  position: absolute;
  top: -0.25rem;
  width: 1.25rem;
  height: 1.25rem;
  margin-left: -0.625rem;
  border-radius: 50%;
  box-shadow: 0 0.125rem 0 rgba(74, 58, 82, 0.2);
  transition: left 90ms linear;
}
.mg-track .mg-pip[data-you='true'] { width: 1.5rem; height: 1.5rem; top: -0.375rem; margin-left: -0.75rem; }

.mg-centre {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  pointer-events: none;
  text-align: center;
}

.mg-card {
  padding: 1.125rem 1.875rem;
  border-radius: 1.625rem;
  background: #fff6eaf2;
  box-shadow: 0 0.5rem 0 rgba(74, 58, 82, 0.18);
  animation: mg-pop 260ms cubic-bezier(0.25, 1.4, 0.5, 1) both;
}
.mg-card h2 { margin: 0 0 0.25rem; font-size: 1.875rem; }
.mg-card p { margin: 0.1875rem 0; font-size: 1.0625rem; opacity: 0.85; }
.mg-card .mg-sub { font-size: var(--lgp-text-min); opacity: 0.7; }

.mg-count {
  font-size: 6rem;
  font-weight: 800;
  color: #fff6ea;
  text-shadow: 0 0.375rem 0 rgba(74, 58, 82, 0.25);
  animation: mg-pop 300ms cubic-bezier(0.25, 1.4, 0.5, 1) both;
}

.mg-shout {
  padding: 0.625rem 1.5rem;
  border-radius: 999px;
  background: #ffd166;
  box-shadow: 0 0.3125rem 0 rgba(74, 58, 82, 0.2);
  font-size: 1.375rem;
  font-weight: 800;
  animation: mg-pop 240ms cubic-bezier(0.25, 1.4, 0.5, 1) both;
}

@keyframes mg-pop {
  from { transform: scale(0.7); opacity: 0; }
  to { transform: scale(1); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .mg-card, .mg-count, .mg-shout { animation: none; }
}
`;

/** Adds the stylesheet once per document. */
export function ensureMiniGameStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLES;
  document.head.append(style);
}

/**
 * The framework's screen layer.
 *
 * Owns the pointer half of the "hold" control and hands the running game an
 * empty element to hang its HUD on.
 */
export class MiniGameOverlay {
  readonly root: HTMLElement;
  readonly content: HTMLElement;

  private readonly hold: HTMLElement;
  private readonly holdText: HTMLElement;

  private pointerHeld = false;
  private quitRequested = false;

  constructor(container: HTMLElement) {
    ensureMiniGameStyles();

    this.root = document.createElement('div');
    this.root.className = 'mg-layer';
    this.root.dataset.shown = 'false';

    this.content = document.createElement('div');
    this.content.className = 'mg-content';

    this.hold = document.createElement('div');
    this.hold.className = 'mg-hold';
    const dot = document.createElement('span');
    dot.className = 'mg-hold-dot';
    this.holdText = document.createElement('span');
    this.holdText.textContent = 'HOLD to go!';
    this.hold.append(dot, this.holdText);

    this.root.append(this.content, this.hold);
    container.append(this.root);

    // pointerdown/up rather than click: a game button has to answer on the way
    // down, and this one has to keep answering all the way until it is let go.
    this.root.addEventListener('pointerdown', this.onPointerDown);
    this.root.addEventListener('pointerup', this.onPointerUp);
    this.root.addEventListener('pointercancel', this.onPointerUp);
    this.root.addEventListener('pointerleave', this.onPointerUp);
    this.root.addEventListener('contextmenu', preventDefault);
  }

  /** True while a finger or mouse button is down anywhere on the layer. */
  get held(): boolean {
    return this.pointerHeld;
  }

  requestQuit(): void {
    this.quitRequested = true;
  }

  /** One-shot: true once after {@link requestQuit}, then cleared. */
  takeQuitRequest(): boolean {
    const requested = this.quitRequested;
    this.quitRequested = false;
    return requested;
  }

  /**
   * **Into one child's own part of the screen** (two players): the layer goes
   * in `container`, her pane, and it is `hud` the park's HUD is put away on
   * while she plays: her pane, or the page's body for a child whose HUD is
   * the page's.
   */
  mount(container: HTMLElement, hud: HTMLElement): void {
    if (this.root.parentElement !== container) container.append(this.root);
    // Her own way out, in her own corner: the page's cross is the whole screen's (`ui/ScreenControls.ts`).
    if (!this.quit) {
      const quit = document.createElement('button');
      quit.type = 'button';
      quit.className = 'screen-btn shop-close leave-x mg-quit';
      quit.setAttribute('aria-label', 'Leave');
      const face = document.createElement('span');
      face.className = 'screen-glyph';
      face.textContent = '✕';
      quit.append(face);
      quit.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        // Not a hold on the game behind it.
        event.stopPropagation();
        this.requestQuit();
      });
      this.root.append(quit);
      this.quit = quit;
    }
    // Her own pane as well, whichever her HUD is on: what is only ever in a pane is put away by it.
    this.hudScopes = hud === container ? [hud] : [hud, container];
  }

  /** Her own cross, with two players ({@link mount}). */
  private quit: HTMLElement | null = null;

  /** What the park's HUD is put away on: the page's body, unless {@link mount} said a child's own pane. */
  private hudScopes: readonly HTMLElement[] | null = null;

  /** Shows or hides the whole layer. Hidden means it stops eating taps too. */
  setShown(shown: boolean): void {
    this.root.dataset.shown = shown ? 'true' : 'false';
    // Fades the park's HUD and touch buttons out from underneath us — see the
    // rule at the top of the stylesheet.
    for (const scope of this.hudScopes ?? [document.body]) {
      if (shown) scope.dataset.minigame = 'true';
      else delete scope.dataset.minigame;
    }
    if (!shown) {
      this.pointerHeld = false;
      this.hold.dataset.held = 'false';
    }
  }

  /** Lights the hold pad up while the go button is down. */
  setHeld(held: boolean): void {
    this.hold.dataset.held = held ? 'true' : 'false';
  }

  /** Swaps the prompt: keyboard players get told about Space. */
  setHoldLabel(text: string): void {
    this.holdText.textContent = text;
  }

  setHoldVisible(visible: boolean): void {
    this.hold.dataset.hidden = visible ? 'false' : 'true';
  }

  /** Empties the game's HUD container, ready for the next visit. */
  clearContent(): void {
    this.content.replaceChildren();
  }

  dispose(): void {
    delete document.body.dataset.minigame;
    this.root.removeEventListener('pointerdown', this.onPointerDown);
    this.root.removeEventListener('pointerup', this.onPointerUp);
    this.root.removeEventListener('pointercancel', this.onPointerUp);
    this.root.removeEventListener('pointerleave', this.onPointerUp);
    this.root.removeEventListener('contextmenu', preventDefault);
    this.root.remove();
  }

  // -------------------------------------------------------------- handlers

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    this.pointerHeld = true;
    try {
      this.root.setPointerCapture(event.pointerId);
    } catch {
      // The pointer has already gone — losing the capture is harmless.
    }
  };

  private readonly onPointerUp = (): void => {
    this.pointerHeld = false;
  };

}

function preventDefault(event: Event): void {
  event.preventDefault();
}
