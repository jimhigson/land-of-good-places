/**
 * **The telly's remote** — what she presses while she sits watching the big
 * telly in her hotel suite (`world/hotel/tv/SuiteTv.ts`).
 *
 * Jim, 20 Dec 2026: *"three big picture buttons, no reading needed"*. So each
 * show is a button that **is a picture of the show** — a still of its own
 * opening moment, drawn by the show itself — and the one that is on wears a
 * thick rainbow-free cream ring (the rainbow is the HIGHLIGHT RULE's, for
 * "you can press this", and every button here already gets it on hover and
 * focus from `style.css`). One more button, the round ×, gets her up.
 *
 * Laid down the right-hand side on a screen wider than tall and across the
 * top on one taller than wide, so it never sits on her (GAME_DESIGN.md's
 * PLAYER RULE): her comfy view has her in the bottom-left corner, watching.
 * Sized in `rem`, so it grows with the screen (the TEXT RULE's root scale).
 *
 * The pictures arrive a frame or two after she sits down (each is drawn the
 * first time its show is ready); until then a button is its show's colour.
 */

/** One show on the remote. */
export interface TvChannel {
  readonly id: string;
  /** For screen readers only — nothing on the remote is written to be read. */
  readonly name: string;
  /** The button's colour until its picture is ready, CSS. */
  readonly colour: string;
}

/** What the remote is a remote for. */
export interface TvRemoteModel {
  readonly channels: readonly TvChannel[];
  /** The show that is on. */
  current(): string;
  pick(id: string): void;
  /** A show's picture as a `data:` URL, once it has been drawn. */
  poster(id: string): string | null;
  getUp(): void;
}

export class TvRemote {
  private readonly root: HTMLElement;
  private readonly shows: HTMLElement;
  private model: TvRemoteModel | null = null;
  private readonly buttons = new Map<string, HTMLButtonElement>();
  /** Pictures already put on their buttons. */
  private readonly pictured = new Set<string>();

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'tv-remote';
    this.root.dataset.shown = 'false';
    this.shows = document.createElement('div');
    this.shows.className = 'tv-remote-shows';
    const off = document.createElement('button');
    off.type = 'button';
    off.className = 'tv-remote-off';
    off.setAttribute('aria-label', 'Get up');
    off.textContent = '✕';
    off.addEventListener('click', () => this.model?.getUp());
    this.root.append(off, this.shows);
    container.appendChild(this.root);
  }

  get isOpen(): boolean {
    return this.model !== null;
  }

  open(model: TvRemoteModel): void {
    this.model = model;
    this.buttons.clear();
    this.pictured.clear();
    this.shows.replaceChildren(
      ...model.channels.map((channel) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tv-remote-show';
        button.setAttribute('aria-label', channel.name);
        button.style.backgroundColor = channel.colour;
        button.addEventListener('click', () => {
          this.model?.pick(channel.id);
          this.update();
        });
        this.buttons.set(channel.id, button);
        return button;
      }),
    );
    this.root.dataset.shown = 'true';
    this.update();
  }

  close(): void {
    this.model = null;
    this.root.dataset.shown = 'false';
  }

  /** Each frame while open: which show is on, and any picture that has arrived. */
  update(): void {
    const model = this.model;
    if (!model) return;
    const current = model.current();
    for (const [id, button] of this.buttons) {
      button.dataset.on = id === current ? 'true' : 'false';
      if (this.pictured.has(id)) continue;
      const picture = model.poster(id);
      if (!picture) continue;
      button.style.backgroundImage = `url("${picture}")`;
      this.pictured.add(id);
    }
  }
}
