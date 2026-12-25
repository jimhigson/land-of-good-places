import { catalogueThing, thingIcon } from '../../ui/thingIcon';
import { iconSvg } from '../../core/icons';

/** The sweet the shower drops — the catalogue's own collectible, as `SpookyHouse.collectCandy` files it. */
const SPOOKY_CANDY_ID = 'candy.spookyHouse';

/**
 * The Spooky House's tiny HUD: a candy counter, and one soft hint at the start.
 *
 * There is no score and no fail state — "it's a toy box" (GAME_DESIGN.md) — so
 * this is deliberately smaller than the Rail Racer's: just enough feedback
 * that a candy dropped in the backpack registers as *something happened*.
 * Reuses the framework's own `mg-pill` / `mg-shout` / `mg-centre` classes
 * (`minigames/overlay.ts`) so it looks like part of the same family of games
 * rather than inventing new chrome.
 */
export interface SpookyHud {
  setCandyCount(count: number): void;
  /**
   * The jump-scare reflex tally (#293) — `hit` out of `total` jump-scares
   * caught in time so far. Shown from the moment the first jump-scare fires,
   * not before: a "0/6" pill sitting there before anything has happened yet
   * would read as a countdown to dread for a six-year-old, which is exactly
   * what this feature is not supposed to be.
   */
  setReflexScore(hit: number, total: number): void;
  /** A short cheerful line, centred, that fades on its own. */
  shout(text: string, seconds?: number): void;
  update(dt: number): void;
  dispose(): void;
}

export function createSpookyHud(container: HTMLElement): SpookyHud {
  const root = document.createElement('div');
  root.style.display = 'contents';

  const topRow = document.createElement('div');
  topRow.className = 'mg-toprow';

  const candyPill = document.createElement('div');
  candyPill.className = 'mg-pill';
  // The sweet she is catching, drawn from its own model (`ui/thingIcon.ts`);
  // only the count is rewritten as it climbs, so the picture is made once.
  const candyCount = document.createElement('b');
  candyCount.textContent = '0';
  candyPill.append(thingIcon(catalogueThing(SPOOKY_CANDY_ID), 'candy'), ' ', candyCount);

  const reflexPill = document.createElement('div');
  reflexPill.className = 'mg-pill';
  reflexPill.style.display = 'none'; // hidden until the first jump-scare fires — see setReflexScore's doc.
  reflexPill.innerHTML = `${iconSvg('bolt')} <b>0/0</b>`;

  topRow.append(candyPill, reflexPill);

  const centre = document.createElement('div');
  centre.className = 'mg-centre';

  root.append(topRow, centre);
  container.append(root);

  let shoutElement: HTMLElement | null = null;
  let shoutTimer = 0;

  return {
    setCandyCount(count: number): void {
      candyCount.textContent = String(count);
    },

    setReflexScore(hit: number, total: number): void {
      reflexPill.style.display = '';
      reflexPill.innerHTML = `${iconSvg('bolt')} <b>${hit}/${total}</b>`;
    },

    shout(text: string, seconds = 2.2): void {
      shoutElement?.remove();
      shoutElement = document.createElement('div');
      shoutElement.className = 'mg-shout';
      shoutElement.textContent = text;
      centre.append(shoutElement);
      shoutTimer = seconds;
    },

    update(dt: number): void {
      if (shoutTimer <= 0) return;
      shoutTimer -= dt;
      if (shoutTimer <= 0) {
        shoutElement?.remove();
        shoutElement = null;
      }
    },

    dispose(): void {
      root.remove();
    },
  };
}
