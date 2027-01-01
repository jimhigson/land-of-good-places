import type { ActorScreen, CameraClaim, ScreenPanel, ScreenWipe } from '../../world/players/Actor';
import { screens, type Screens } from '../../core/input/Screens';
import { cut } from './sessionDoors';

/** What of a session its screen asks: her own half's iris, when she has one (`sessionWipe.ts`). */
interface WipeOwner {
  readonly wipe: ScreenWipe | null;
  readonly wiping: boolean;
}

/**
 * **One child's own part of the screen** (`ActorScreen`): the seam for
 * everything that used to take the whole screen for player one: a ride's
 * camera, a panel, a card, a curtain game, a book.
 *
 * - **Her camera**: {@link claimCamera}. Her picture (her half, with two) is
 *   drawn through the claimed camera until the claim is let go. Two children
 *   in the same `vehicle` get one full-screen picture (`views/screenClaims.ts`).
 * - **Her panels**: {@link overlay}. Her pane with two players, the page's
 *   root with one.
 * - **Her iris**: {@link wipe}. Her half's with two players, the whole
 *   screen's with one.
 * - **Her buttons**: {@link takeControls}. A panel of hers has her use
 *   button, and nothing in the park is offered to her, while the other
 *   child plays on.
 *
 * With one player every answer is the whole screen's, as it always was.
 */
export class SessionScreen implements ActorScreen {
  /** The page's root, where everything went with one player. `Game` says. */
  page: HTMLElement | null = null;
  /** Her own pane over her half, with two players (`hud/PlayerHalves.ts` says); null with one. */
  pane: HTMLElement | null = null;
  /** The whole screen's iris, for a child with no half of her own. `Game` says. */
  whole: ScreenWipe | null = null;
  /**
   * **Her picture is hers alone**, never the one two children share
   * (`views/Together.ts`), for a reason that is not a camera claim: a second
   * child's follow camera in a stall's shot (`game/stalls/ownScreens.ts`;
   * player one's camera says so itself, `IsoCamera.claimed`), or a curtain
   * game in her half (`game/stalls/booths.ts`).
   */
  ownShot = false;
  /** The page's for player one; a second child's own, driven from her controls (`ownScreens.ts`). */
  buttons: Screens = screens;
  private readonly owner: WipeOwner;
  private readonly claims: CameraClaim[] = [];
  private readonly panels: ScreenPanel[] = [];

  constructor(owner: WipeOwner) {
    this.owner = owner;
  }

  overlay(): HTMLElement {
    return this.pane ?? this.page ?? document.body;
  }

  readonly wipe: ScreenWipe = (midpoint, onOpened, ready, onOpening) => {
    const iris = this.owner.wipe ?? this.whole;
    if (iris) iris(midpoint, onOpened, ready, onOpening);
    // No iris anywhere (a headless test): the change is made at once.
    else cut(midpoint, ready, onOpened);
  };

  get wiping(): boolean {
    return this.owner.wiping;
  }

  claimCamera(claim: CameraClaim): () => void {
    this.claims.push(claim);
    return () => {
      const at = this.claims.indexOf(claim);
      if (at >= 0) this.claims.splice(at, 1);
    };
  }

  get claim(): CameraClaim | null {
    return this.claims[this.claims.length - 1] ?? null;
  }

  takeControls(panel: ScreenPanel): () => void {
    this.panels.push(panel);
    return () => {
      const at = this.panels.indexOf(panel);
      if (at >= 0) this.panels.splice(at, 1);
    };
  }

  get controlsTaken(): boolean {
    return this.panels.length > 0;
  }

  /** The panel that has her buttons: the last to take them. */
  get panel(): ScreenPanel | null {
    return this.panels[this.panels.length - 1] ?? null;
  }
}
