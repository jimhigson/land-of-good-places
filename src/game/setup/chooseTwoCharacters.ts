import type { SaveSlot } from '../../state/slots';
import type { CharacterCreationChoice } from '../../state/store';
import type { SlotEntry } from '../../ui/SlotPicker';
import { SplitCreators } from '../../ui/SplitCreators';
import { TwoPlayerPicker, type PlayerPick } from '../../ui/TwoPlayerPicker';
import type { PlaySetup } from './playSetup';
import { openSeats } from './seatControls';
import { chooseSecondCharacter } from './secondCharacter';

/**
 * **Two children say who they are, and the park starts**: "Who's playing?"
 * with a marker each (`ui/TwoPlayerPicker.ts`), then, for an empty card, the
 * creator in that child's half (`ui/SplitCreators.ts`), then on.
 *
 * Nothing starts until **both** have chosen, and until nobody is still making
 * anybody. Then player two's choice is left for the game
 * (`secondCharacter.ts`), and player one's is started the way one player's
 * always is: her slot becomes the page's, which can mean the page opens
 * itself again to build her park. That is the host's to do (`main.ts`), so
 * the park's boot stays in one place.
 */
export interface TwoCharactersHost {
  readonly container: HTMLElement;
  readonly setup: PlaySetup;
  /** The five cards as they are now. */
  readonly slots: readonly SlotEntry[];
  /** The game played last, if it is still there: where player one's marker starts. */
  readonly lastPlayed: SaveSlot | null;
  /** This build, written beside a character just made (`SecondCharacter.made`). */
  readonly version: string;
  /** Player one carries on the game in `slot`. */
  resume(slot: SaveSlot): void;
  /** Player one starts a new game in `slot` as `choice`. */
  startNew(slot: SaveSlot, choice: CharacterCreationChoice): void;
  /** Back to "How many players?". */
  back(): void;
}

/**
 * What the mouse pointer says on these screens. `mp/w2-cursors` draws the
 * pointers and has `setPointerBadge(words | null)`: when that branch and this
 * one are joined, this is the one place to hand it over
 * (`const pointerBadge: PointerBadge = setPointerBadge`).
 */
type PointerBadge = (words: string | null) => void;
const pointerBadge: PointerBadge | undefined = undefined;

export function chooseTwoCharacters(host: TwoCharactersHost): void {
  const seats = openSeats(host.setup);
  if (!seats) {
    host.back();
    return;
  }
  const start = (picks: readonly [PlayerPick, PlayerPick], made: readonly [CharacterCreationChoice | null, CharacterCreationChoice | null]): void => {
    seats.close();
    const [one, two] = picks;
    chooseSecondCharacter({ slot: two.slot, ...(made[1] ? { made: { version: host.version, choice: made[1] } } : {}) });
    if (made[0]) host.startNew(one.slot, made[0]);
    else host.resume(one.slot);
  };
  new TwoPlayerPicker(host.container, host.slots, host.lastPlayed, host.setup, seats, {
    ...(pointerBadge ? { pointerBadge } : {}),
    onBack: () => {
      seats.close();
      host.back();
    },
    onBoth: (picks) => {
      if (!picks[0].fresh && !picks[1].fresh) {
        start(picks, [null, null]);
        return;
      }
      const plan = (pick: PlayerPick) => ({ fresh: pick.fresh, save: host.slots.find((entry) => entry.slot === pick.slot)?.save ?? null });
      new SplitCreators(host.container, [plan(picks[0]), plan(picks[1])], host.setup, seats, { onDone: (made) => start(picks, made) });
    },
  });
}
