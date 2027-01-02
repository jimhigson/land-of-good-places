import { gameStore, wearableSlot, type CharacterStore, type GameState, type InventoryItem } from '../state';

/**
 * **What she can do with a thing from her Cute-o-dex** — the one owner of it.
 *
 * Jim, 16 Dec 2026: the Cute-o-dex *"should allow use such as wearing the item,
 * ie there is no separate concept of having an item in backpack vs being in the
 * c-o-d."* So everything the old backpack drawer let her do with a thing —
 * wear it, hold it — and everything the old book let her do — bring it out to
 * walk with her — is asked here, of the thing's own kind, and offered on the
 * shelf. Collected means hers to use.
 *
 * The book is a book of kinds, not of individual purchases: a child who has
 * three bunnies pressed one bunny, and expects all three to do the same thing.
 * Wearing and holding take the newest copy, which is the one she just got.
 */
export interface DexUse {
  /** The words on the button: a call to action a six-year-old can read. */
  readonly label: string;
  /** Does it, through the store. */
  readonly run: () => void;
}

/**
 * Every use there is for the thing filed under catalogue id `id`, the likeliest first — `E` presses that one.
 * `store`: whose thing it is, and so whose store each use is done through; player one's without it.
 */
export function dexUses(id: string, state: GameState, store: CharacterStore = gameStore): DexUse[] {
  const copies = state.inventory.filter((item) => item.id === id);
  const newest = copies[copies.length - 1];
  if (!newest) return [];

  const uses: DexUse[] = [];
  const slot = wearableSlot(newest.kind);
  const held = copies.find((item) => item.uid === state.carriedUid);

  // Worn things are worn: a crown is for her head. A hat is also something she
  // can hold (a bought one lands in her hands), and wearing wins — see
  // `wearableSlot` — but one in her hands can still be put down.
  if (slot !== null) {
    const worn = copies.find((item) => isWorn(item, state));
    uses.push(
      worn
        ? { label: 'Take it off', run: () => wear(store, slot, null) }
        : { label: 'Wear it!', run: () => wear(store, slot, newest.uid) },
    );
  }

  // A balloon is held on its string by coming out (`entities/HeldBalloon.ts`),
  // never in a fist (`CarriedItem` declines balloons), so for one "hold it" and
  // "bring it along" are the same press.
  if (newest.kind === 'balloon') {
    const out = isOut(id, state);
    uses.push(
      out
        ? {
            label: 'Put it away',
            run: () => {
              if (held) store.setCarried(null);
              store.setFollowingById(id, false);
            },
          }
        : { label: 'Hold it', run: () => store.setFollowingById(id, true) },
    );
    return uses;
  }

  // Walking with her is the whole point of a pet or a toy, so it comes first.
  if (newest.paradeable) {
    uses.push(
      isOut(id, state)
        ? { label: 'Put it away', run: () => store.setFollowingById(id, false) }
        : { label: 'Come along!', run: () => store.setFollowingById(id, true) },
    );
  }

  if (held) uses.push({ label: 'Put on shelf', run: () => store.setCarried(null) });
  else if (newest.carryable && slot === null) {
    uses.push({ label: 'Hold it', run: () => store.setCarried(newest.uid) });
  }

  return uses;
}

/**
 * Where the thing is right now, in her words — read off the book's own
 * `placement`, which the store derives from every slot there is
 * (`refreshPlacement`), so it is right for a hat, a jet pack and whatever gets
 * worn next.
 */
export function dexWhere(id: string, state: GameState): string {
  const entry = state.collection[id];
  if (!entry?.discovered) return 'Not found yet';
  switch (entry.placement) {
    case 'carried':
      return 'In my hands';
    case 'worn':
      return 'Wearing it!';
    case 'parade':
      return state.inventory.some((item) => item.id === id && item.kind === 'balloon') ? 'Holding it!' : 'With me!';
    case 'eaten':
      return 'Eaten! Yum!';
    default:
      return 'On my shelf';
  }
}

/** True while any copy of `id` is being used — worn, held, or out with her. The cubby's frame turns pink. */
export function dexInUse(id: string, state: GameState): boolean {
  const placement = state.collection[id]?.placement;
  return placement === 'carried' || placement === 'worn' || placement === 'parade';
}

function isOut(id: string, state: GameState): boolean {
  return state.inventory.some((item) => item.id === id && item.following);
}

function isWorn(item: InventoryItem, state: GameState): boolean {
  return (
    item.uid === state.wornHatUid ||
    item.uid === state.wornFlowerUid ||
    item.uid === state.wornJetpackUid ||
    item.uid === state.wornKeychainUid
  );
}

function wear(store: CharacterStore, slot: NonNullable<ReturnType<typeof wearableSlot>>, uid: string | null): void {
  if (slot === 'hat') store.setWornHat(uid);
  else if (slot === 'flower') store.setWornFlower(uid);
  else if (slot === 'jetpack') store.setWornJetpack(uid);
  else store.setWornKeychain(uid);
}
