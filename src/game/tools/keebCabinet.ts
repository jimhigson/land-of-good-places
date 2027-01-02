import { KEEB_KERB_ACCENT, KEEB_KERB_ID, loadKeebKerb } from '../../minigames/keebKerb/api';
import { flagsOf } from '../../state/profile';
import { iconNameOr } from '../../core/icons';
import type { PrizeParadeItem } from '../../ui/DexPrize';
import { playSurpriseChime } from '../../ui/chime';
import type { CuteODex } from '../../ui/CuteODex';
import { catalogueThing } from '../../ui/thingIcon';
import { awardKeebKerbKeychain, KEEB_KERB_PRIZE_COPY, keebKerbProgress, reachKeebKerbLevel } from '../../world/arcade/keebKerbKeychain';
import type { Actor } from '../../world/players';
import type { World } from '../../world/World';
import type { PlayerSessions } from '../session/PlayerSessions';
import type { Booths } from '../stalls/booths';

/** What of the game the cabinet is played in. */
export interface CabinetHost {
  readonly booths: Booths;
  readonly sessions: PlayerSessions;
  readonly world: World;
  /** Player one's Cute-o-dex: her prize card is its celebration. */
  readonly cuteODex: CuteODex;
}

/** What only `Game` can say. */
export interface CabinetParts {
  /** Something else of player one's has the screen (an iris, her book): her prize card waits. */
  firstBusy(): boolean;
  /** The Cute-o-dex of a child who is not player one, or null (`game/menus/PlayerMenus.ts`). */
  dexOf(index: number): CuteODex | null;
  /** A second child has a book open: her card waits for it, as player one's does. */
  reading(index: number): boolean;
}

/**
 * **The Keeb-Kerb cabinet's Play** (#791), for whichever child pressed it:
 * the game, opened where *she* saved it (the furthest level she has reached,
 * and whether she has finished), in her own mini-game host
 * (`game/stalls/booths.ts`), so with two players it is in her own half, from
 * her own controls, and the other plays on. One cabinet: first come, first
 * served ({@link playedBy}).
 *
 * Each level she reaches is remembered in her own save (`keebKerbReached`,
 * only ever further); finishing awards her the keychain, once, and the first
 * time it is celebrated in her own Cute-o-dex (her own half) as her curtain
 * opens back onto the arcade.
 */
export class KeebCabinet {
  private readonly host: CabinetHost;
  private readonly parts: CabinetParts;
  /** The keychain each child has won and not yet been shown, by her number. */
  private readonly waiting: (PrizeParadeItem | undefined)[] = [];

  constructor(host: CabinetHost, parts: CabinetParts) {
    this.host = host;
    this.parts = parts;
    host.world.arcade.attachKeebKerb({ play: (by) => this.open(by), playedBy: () => this.playedBy() });
  }

  /** Whose game the cabinet's is now, or null. */
  playedBy(): Actor | null {
    return this.host.booths.playedBy(KEEB_KERB_ID);
  }

  /** Opens the game for `by` (player one where nobody is named). False while it is the other child's, or anything has her. */
  open(by?: Actor): boolean {
    const index = by?.index ?? 0;
    const session = this.host.sessions.at(index);
    if (!session) return false;
    const { store } = session;
    const flags = flagsOf(store);
    return this.host.booths.play(
      {
        id: KEEB_KERB_ID,
        accent: KEEB_KERB_ACCENT,
        create: () =>
          loadKeebKerb({
            ...keebKerbProgress(store.get(), flags),
            onProgress: (reached) => reachKeebKerbLevel(reached, flags),
            onComplete: () => {
              const award = awardKeebKerbKeychain(store);
              if (!award.first) return;
              const thing = catalogueThing(award.item.id);
              this.waiting[index] = { icon: iconNameOr(award.item.icon), displayName: award.item.displayName, ...(thing ? { thing } : {}) };
            },
          }),
      },
      by,
    );
  }

  /** Every frame, once the mini-games have had theirs: a keychain's moment, when its child's curtain is open again and nothing else has her screen. */
  update(): void {
    const { waiting } = this;
    if (waiting.length === 0) return;
    const { booths, sessions, cuteODex } = this.host;
    for (let i = 0; i < waiting.length; i += 1) {
      const prize = waiting[i];
      if (!prize || booths.at(i)?.active) continue;
      const dex = i === 0 ? cuteODex : this.parts.dexOf(i);
      const session = sessions.at(i);
      // A child who has left the game: there is nobody to show it to.
      if (!dex || !session) {
        waiting[i] = undefined;
        continue;
      }
      if (dex.isOpen || (i === 0 ? this.parts.firstBusy() : session.wiping || this.parts.reading(i))) continue;
      waiting[i] = undefined;
      dex.celebrate(KEEB_KERB_PRIZE_COPY, [prize]);
      playSurpriseChime();
    }
  }
}
