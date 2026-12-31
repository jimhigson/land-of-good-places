import { gameStore } from './store';
import { saveFlags } from './flags';
// Data only (the index and the six chapter books it lists import nothing but types), so a state module may read it without pulling the world in.
import { CHAPTER_BOOKS } from '../world/library/chapterBooks/index';
import { PENGUIN_HOUSE_IN_PARK } from '../world/penguinHouse/dimensions';
import type { IconName } from '../core/icons';

/**
 * Things to *do*, as opposed to things to own.
 *
 * The Cute-o-dex has always had a "Secrets 🌟" section and nothing has ever
 * been in it — every other page is built from the shop catalogue, and a shop
 * cannot sell you "beat the other cart on the rails". So secrets get their own
 * little table, the same way flowers do (`FLOWER_COLOURS`, picked rather than
 * bought, rendered from their own list in `CuteODex`).
 *
 * They are recorded through the ordinary {@link gameStore.collect} path, so a
 * secret is a `CuteThing` like any other: it shows as a silhouette until you
 * do it, it counts towards the book's total, it is saved and restored with
 * everything else, and the completion prize waits for it.
 *
 * The point of a "thing to do" is that nobody tells you exactly what it is.
 * The card says `???` until it happens, with a hint for a child who presses it
 * (Jim, 25 Dec 2026), and then it says what you did — which is how a
 * six-year-old finds out that doing it was worth it.
 */
export interface Secret {
  /** Stable id and Cute-o-dex key, e.g. `secret.railRace`. */
  readonly id: string;
  /** What the card is called once it is found. */
  readonly name: string;
  /** Its emoji — shown crushed to a silhouette while it is still unfound. */
  readonly icon: IconName;
  /** What the card says underneath, once you have done it. */
  readonly done: string;
  /** What the Cute-o-dex says until then: the place or the kind of thing to do, never the exact action. */
  readonly hint: string;
  /**
   * Its card shows a picture of this model rather than the emoji — in colour
   * once found, a silhouette until then (`ui/dexShelfModels.ts` builds it).
   * Data only here: the state layer imports no art.
   */
  readonly model?: 'axolotl';
}

export const RED_SELFIE_SECRET = 'secret.spicyChips';
export const SPARKLY_SELFIE_SECRET = 'secret.sparklySelfie';
export const BALL_PIT_SECRET = 'secret.troublemaker';
export const KEEB_STORIES_SECRET = 'secret.keebStories';

/**
 * Down the penguins' own slide (Jim, 30 Dec 2026). Awarded by
 * `world/penguinHouse/iceSlide.ts` as she hits the pool.
 */
const PENGUIN_SLIDE: Secret = {
  id: 'secret.penguinSlide',
  name: 'Honorary penguin',
  icon: 'penguin',
  hint: 'Penguins know how to have fun. Do as they do.',
  done: 'You slid down the penguins’ own ice slide!',
};

export const SECRETS: readonly Secret[] = [
  {
    id: 'secret.railRace',
    name: 'Race winner',
    icon: 'trophy',
    hint: 'Somebody on the rails wants to race you.',
    done: 'You beat the other cart on the rails!',
  },
  {
    id: 'secret.keychain',
    name: 'Keyring collector',
    icon: 'key',
    hint: 'Your backpack would love something dangly.',
    done: 'You collected your first keychain!',
  },
  // The Reptile House's two deeds (`world/reptileHouse/`): every one of its
  // fifteen exhibits greeted, and all five hiding baby snakes found.
  {
    id: 'secret.metTheReptiles',
    name: 'Reptile friend',
    icon: 'lizard',
    hint: 'Everybody in the Reptile House likes a hello.',
    done: 'You said hi to every animal in the house!',
  },
  {
    id: 'secret.snakeSpotter',
    name: 'Snake spotter',
    icon: 'snake',
    hint: 'Tiny tails are hiding in the Reptile House.',
    done: 'You found all five hiding baby snakes!',
  },
  // The Library's story time (#718): sat on a story cushion from before the
  // owl's first word to her last — awarded by `world/library/storyTime.ts`.
  {
    id: 'secret.storyTime',
    name: 'Story listener',
    icon: 'book',
    hint: 'Listen out for the owl in the Library.',
    done: 'You sat and listened to a whole story!',
  },
  // The Library's big readers' shelf (track D of #714): every chapter book
  // read to its end. Awarded by `world/library/readBooks.ts`'s `markBookRead`,
  // the one owner of that rule. The picture books keep their own prize.
  //
  // **Listed only while there is a chapter book to read** (browser QA round
  // 1, 23 Oct 2026): with the shelf empty it could never be earned, so its
  // card sat at "???" for good and the Cute-o-dex could never reach its own
  // total. The shelf is the one owner of whether it exists: when the chapter
  // books land, the card comes with them, and nobody adds it by hand.
  ...(CHAPTER_BOOKS.length > 0
    ? [
        {
          id: 'secret.bigReader',
          name: 'Big reader',
          icon: 'books' as const,
          hint: 'One Library shelf is for very good readers.',
          done: 'You read every chapter book!',
        },
      ]
    : []),
  // The Library's hidden den (#719): found behind the secret shelf, and its
  // baby dragon met — awarded by `world/library/LibraryDen.ts` the first time
  // she stands near its nest, and again (idempotently) by its "Say hi!" chip.
  {
    id: 'secret.babyDragon',
    name: 'Dragon friend',
    icon: 'star',
    hint: 'One Library bookcase is not like the others.',
    done: 'You found the baby dragon in the den!',
  },
  // The hotel telly's nature documentary (`world/hotel/tv/axolotlShow.ts`):
  // one whole showing watched from its first shot to its last, in one go.
  // Awarded by `SuiteTv` when the film reports it ran out.
  {
    id: 'secret.axolotlFilm',
    name: 'Axolotl fan',
    icon: 'lizard',
    hint: 'Something good is on the telly in the hotel.',
    done: 'You watched the whole axolotl film!',
    model: 'axolotl',
  },
  // Down the log flume's fall with no log under her (Jim, 27 Dec 2026).
  // Awarded by `world/flume/footSlide.ts` as she hits the pool.
  {
    id: 'secret.flumeSlide',
    name: 'Water slider',
    icon: 'waterslide',
    hint: 'Who says you need a log?',
    done: 'You slid down the log flume with no log!',
  },
  // Listed once the Penguin House stands in the park: until then nobody could find it.
  ...(PENGUIN_HOUSE_IN_PARK ? [PENGUIN_SLIDE] : []),
  // A selfie taken while her face is red from spicy sauce (Jim, 28 Dec 2026). Awarded by `selfie/redSelfie.ts` once there is a photo.
  {
    id: RED_SELFIE_SECRET,
    name: 'Hot stuff',
    icon: 'hotChilli',
    hint: 'Some faces are worth a photo.',
    done: 'You took a selfie with a bright red face!',
  },
  // A selfie with fireworks in the sky behind her (Jim, 30 Dec 2026). Awarded by `selfie/redSelfie.ts`, which is told only of sparks that can be seen in the photo.
  {
    id: SPARKLY_SELFIE_SECRET,
    name: 'Sparkly selfie',
    icon: 'firework',
    hint: 'The night sky can look good in a photo.',
    done: 'You took a selfie with fireworks in the sky!',
  },
  // Not a ball left in the ball pit (Jim, 28 Dec 2026). Awarded by `Building` when the last is out.
  {
    id: BALL_PIT_SECRET,
    name: 'Troublemaker',
    icon: 'ballPit',
    hint: 'Does the ball pit have to be so full?',
    done: 'You kicked every single ball out of the ball pit!',
  },
  // The first snowball of hers to hit another child (Jim, 28 Dec 2026).
  // Awarded by `world/snowballs/Snowballs.ts`.
  {
    id: 'secret.snowball',
    name: 'Snowball fight',
    icon: 'snowball',
    hint: 'Snow is good for more than walking on.',
    done: 'You hit somebody with a snowball!',
  },
  // Every one of Keeb-Kerb's stories watched to its end (Jim, 29 Dec 2026).
  // Awarded by `minigames/keebStories/names.ts`.
  {
    id: KEEB_STORIES_SECRET,
    name: "Keeb-Kerb's best friend",
    icon: 'heart',
    hint: 'Keeb-Kerb always has something going on at home.',
    done: "You watched all of Keeb-Kerb's stories!",
  },
];

/** Every one there is, on the page or not yet. */
const BY_ID = new Map<string, Secret>([...SECRETS, PENGUIN_SLIDE].map((secret) => [secret.id, secret]));

/**
 * How many baby snakes hide in the Reptile House — the "Snake spotter" total.
 * `world/reptileHouse/exhibits.ts` hides exactly this many, and refuses to
 * build if it does not.
 */
export const HIDDEN_BABY_COUNT = 5;

/**
 * **What an unfound secret's card says instead of `???`, once she is part way
 * there** — `"2/5"` for the baby snakes (Jim, 24 Dec 2026: *"In the
 * cute-o-dex for this one, show 1/5, 2/5 etc in place of the "???" if at
 * least one is found"*). `null` means show `???`: nothing started yet, a
 * secret with no count, or one already found (which shows its name).
 */
export function secretProgressLabel(id: string): string | null {
  if (id !== 'secret.snakeSpotter') return null;
  if (gameStore.get().collection[id]?.discovered === true) return null;
  const found = saveFlags.reptileBabiesFound.size;
  return found > 0 ? `${Math.min(found, HIDDEN_BABY_COUNT)}/${HIDDEN_BABY_COUNT}` : null;
}

/**
 * Records a thing-to-do as done, the first time it happens.
 *
 * Deliberately cheap enough to call from a hot path, because the alternative is the caller keeping its
 * own "have I done this yet" flag, which is a flag that a save/reload can get
 * out of step with the book. After the first time this is one map lookup and
 * one property read, and it allocates nothing.
 *
 * `placement` has to be one of the `CUTE_PLACEMENTS`, none of which really
 * describes a deed; `backpack` is the inert one — only `parade` has any effect
 * on the world, and nothing walks behind you because you won a race.
 */
export function discoverSecret(id: string): void {
  if (gameStore.get().collection[id]?.discovered === true) return;
  const secret = BY_ID.get(id);
  if (!secret) return;
  const keep = (): void => gameStore.collect(secret.id, secret.name, 'secret', 'shelf');
  // Not on the page yet: hers all the same, and nothing is said of it.
  if (SECRETS.includes(secret)) keep();
  else gameStore.quietly(keep);
}
