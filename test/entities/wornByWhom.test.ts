import { beforeEach, describe, expect, it } from 'vitest';
import { Group } from 'three';
import { WornFlower } from '../../src/entities/WornFlower';
import { CharacterStore, ParkSession, gameStore } from '../../src/state';

/**
 * **What is drawn on a child is what that child has.**
 *
 * The things a character wears and carries are store subscribers
 * (`WornHat`, `WornFlower`, `WornJetpack`, `WornKeychain`, `CarriedItem`,
 * `HeldBalloons`, the `Parade`), and each used to subscribe to the one store
 * there was. With two children each is handed the store of the child it is
 * drawn on, and is player one's when it is handed none, which is every
 * construction written before there could be two.
 *
 * Shown on the flower in her hair, because it is the one of them that builds
 * what it draws on the spot from nothing but a colour: no model to fetch and
 * no canvas. The others take their store the same way, as their last
 * constructor argument.
 */

/** Lets the store's coalesced notification run. */
const settle = (): Promise<void> => new Promise((resolve) => queueMicrotask(resolve));

const flowersOn = (hair: Group): string[] => hair.children.map((child) => child.name);

describe('a flower in her hair', () => {
  let session: ParkSession;
  let one: CharacterStore;
  let two: CharacterStore;

  beforeEach(() => {
    session = new ParkSession();
    one = new CharacterStore(session);
    two = new CharacterStore(session, 'guest');
  });

  it('is drawn on the child who picked it, and not on the other', async () => {
    const hairOne = new Group();
    const hairTwo = new Group();
    const onOne = new WornFlower(() => hairOne, one);
    const onTwo = new WornFlower(() => hairTwo, two);

    two.collectFlower('red');
    await settle();
    expect(flowersOn(hairTwo)).toEqual(['hairFlower.red']);
    expect(flowersOn(hairOne)).toEqual([]);

    one.collectFlower('blue');
    await settle();
    expect(flowersOn(hairOne)).toEqual(['hairFlower.blue']);
    expect(flowersOn(hairTwo), 'hers is still the one she picked').toEqual(['hairFlower.red']);

    onOne.dispose();
    onTwo.dispose();
  });

  it('is put back on a rebuilt model from her own store', async () => {
    let hair = new Group();
    const worn = new WornFlower(() => hair, two);
    two.collectFlower('pink');
    one.collectFlower('white');
    await settle();

    // Her wardrobe rebuilds her: a new model, with a new place for the flower.
    hair = new Group();
    worn.rebind();
    expect(flowersOn(hair)).toEqual(['hairFlower.pink']);
    worn.dispose();
  });

  it("is player one's when no store is named, as it was before there were two", async () => {
    const hair = new Group();
    const worn = new WornFlower(() => hair);
    const before = gameStore.get().wornFlowerUid;
    try {
      two.collectFlower('red');
      await settle();
      expect(flowersOn(hair), "the second child's flower is not on player one").toEqual([]);

      gameStore.collectFlower('violet');
      await settle();
      expect(flowersOn(hair)).toEqual(['hairFlower.violet']);
    } finally {
      gameStore.setWornFlower(before);
      worn.dispose();
    }
  });
});
