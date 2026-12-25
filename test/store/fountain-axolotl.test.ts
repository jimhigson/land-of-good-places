import '../../scripts/headless-canvas.mjs';
import '../../scripts/lib/keebKerbPetBody.mts';
import { beforeEach, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { IsoCamera } from '../../src/core/IsoCamera';
import type { FrameContext } from '../../src/core/types';
import { Physics } from '../../src/physics/Physics';
import { gameStore } from '../../src/state';
import type { SaveFile } from '../../src/state/save';
import { loadSave, SAVE_KEY, SAVE_VERSION, writeSave } from '../../src/state/save';
import { Fountain, FOUNTAIN_RIM_RADIUS } from '../../src/world/Fountain';
import { FountainAxolotlHome } from '../../src/world/fountainAxolotlHome';
import { FOUNTAIN_AXOLOTL } from '../../src/world/interiors';
import type { PetGuest } from '../../src/world/petInvite/invites';
import { AXOLOTL_PET } from '../../src/world/building/shops/axolotlPet';
import { shopItem } from '../../src/world/building/shops/catalogue';

/**
 * **She asks the axolotl in the fountain, and it is hers for good** (#1070):
 * the real fountain, the real "Invite to join" and the real save file, written to
 * and read back from a stand-in `localStorage`. That it stays in the water on
 * every park is `theAxolotlStaysInTheWater` in `test/procgen/invariants.ts`.
 *
 * Proved red by taking the `ownsAxolotl` test out of `FountainAxolotlHome.moveIn`.
 */

const camera = {
  focusPoint: new Vector3(),
  worldUnitsPerPixel: 0.01,
  clampToFrustum: (point: Readonly<Vector3>) => new Vector3(point.x, point.y, point.z),
  isOnScreen: () => true,
} as unknown as IsoCamera;

const DT = 1 / 60;
let storage: Map<string, string>;

beforeEach(async () => {
  storage = new Map();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  };
  gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: {}, flags: {} });
  await FOUNTAIN_AXOLOTL.load();
});

const owned = () => gameStore.get().inventory.filter((item) => item.id === AXOLOTL_PET.id);

/** A park's fountain with her `out` metres from its middle, lived a frame at a time. */
function park(out: number) {
  const home = new FountainAxolotlHome(new Fountain(new Physics(), 3, -4), camera);
  const her = new Vector3(3 + out, 0, -4);
  const guests: PetGuest[] = [];
  /** As the scene does: hers from the press, and out of the water once it has nodded. */
  home.invite = (guest) => {
    guests.push(guest);
    gameStore.invitePet(guest.spec);
    gameStore.petArrived();
    return true;
  };
  let elapsed = 0;
  const live = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) {
      elapsed += DT;
      home.update({ dt: DT, elapsed, playerPosition: her } as FrameContext);
      home.interactZones();
    }
  };
  const press = (): void => {
    const [action] = home.interactZones()[0]?.actions?.() ?? [];
    if (!action) throw new Error('no "Invite to join" to press');
    expect(action.label).toBe('Invite to join');
    action.run();
  };
  return { home, her, guests, live, press };
}

describe('the axolotl in the fountain', () => {
  it('is fetched only when she comes near', () => {
    const { home, live, her } = park(200);
    live(0.5);
    expect(home.out).toBeNull();
    her.x = 3 + 20;
    live(0.5);
    expect(home.out).not.toBeNull();
    expect(home.interactZones()).toHaveLength(1);
  });

  it('comes to her side and peeps up to be asked, then leaves the water empty', () => {
    const { home, live, press, guests } = park(FOUNTAIN_RIM_RADIUS + 4);
    live(4);
    press();
    expect(home.interactZones(), 'offered again while it is being asked').toHaveLength(0);
    expect(guests).toHaveLength(1);
    const { stand, at, ready, leave } = guests[0]!.home!;
    const out = Math.hypot(stand.x - 3, stand.z + 4);
    expect(out, 'sent into the fountain, or away from it').toBeGreaterThan(FOUNTAIN_RIM_RADIUS + 0.3);
    expect(out).toBeLessThan(FOUNTAIN_RIM_RADIUS + 2);
    live(3);
    expect(ready(), 'still not come to her after three seconds').toBe(true);
    const it = home.out!.worldOf(new Vector3());
    expect(Math.hypot(it.x - at.x, it.z - at.z), 'somewhere else than it said').toBeLessThan(0.3);
    leave();
    live(0.1);
    expect(owned(), 'one press, one axolotl').toHaveLength(1);
    expect(owned()[0]!.following).toBe(true);
    expect(shopItem(AXOLOTL_PET.id), 'not in the catalogue the parade and the Cute-o-dex are built from').toBeDefined();
    expect(home.out, 'the fountain is empty once she has it').toBeNull();
  });

  it('is saved, comes back with her game, and there is not another', () => {
    const first = park(FOUNTAIN_RIM_RADIUS + 2);
    first.live(1);
    first.press();
    const file: SaveFile = { v: SAVE_VERSION, at: 1, purchases: gameStore.purchases, game: gameStore.savedGame(), flags: {} };
    expect(writeSave(file)).toBe(true);
    expect(storage.get(SAVE_KEY)).toContain(AXOLOTL_PET.id);

    // The page is opened again: a new game, then her save.
    gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: {}, flags: {} });
    expect(owned()).toHaveLength(0);
    gameStore.hydrate(loadSave()!);
    expect(owned()).toHaveLength(1);
    expect(owned()[0]!.following).toBe(true);
    const again = park(FOUNTAIN_RIM_RADIUS + 2);
    again.live(3);
    expect(again.home.out, 'a second axolotl').toBeNull();
    expect(again.home.interactZones()).toHaveLength(0);
  });
});
