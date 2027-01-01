/**
 * **How big each model file may be**, in KB: every `.glb` in `src/art/assets/`
 * the game fetches (`src/core/modelFile.ts`). The one list; `check:boot-chunk`
 * holds the build to it, and each script that writes a model asks it as it
 * finishes ({@link holdToBudget}).
 *
 * The usual figure is 150 KB, Jim's ruling of 31 July 2026 for one character.
 * A budget is there to catch a slip — a finer subdivision, a second atlas —
 * and not to be grown into: whoever raises one says here what it buys.
 */
import { statSync } from 'node:fs';
import { basename, resolve } from 'node:path';

export const MODEL_DIR = 'src/art/assets';

export const MODEL_BUDGET_KB: Readonly<Record<string, number>> = {
  'statueLight.glb': 30,
  'icicles.glb': 14,
  'arcade.glb': 240,
  'arcadeRoom.glb': 340,
  'axolotlPet.glb': 150,
  'babySnake.glb': 110,
  // One model for every crossing of every park: 14,850 triangles with its two
  // tiling maps, and a far level of 1,316 under a baked atlas. What ships is
  // the two halves of `bridgeShell.glb`.
  'bridgeFar.glb': 160,
  'bridgeNear.glb': 480,
  'cart.glb': 150,
  'catBus.glb': 170,
  'castle.glb': 200,
  // Half of it the 36-capsule pile the zoom comes in close on.
  'clawMachine.glb': 560,
  'cruiserCar.glb': 150,
  'cruiserStation.glb': 200,
  // Nearly all of it the eighteen covers' pictures, bright and read.
  'displayBook.glb': 200,
  'doorframes.glb': 400,
  // Its rug is one shape, and carries its two colours in its corners.
  'keebDinner.glb': 345,
  // Eighteen things and two people, in 32-bit positions and normals, as Sculta writes them.
  'castleShow.glb': 160,
  'keebHouse.glb': 100,
  // What his other stories are told with: some 25 small things, each a few parts,
  // and a pie he fits in whole, before and after it is broken (317 KB).
  'keebStories.glb': 800,
  // The long book on its stand, and eleven small things from its story: 29
  // parts of 32-bit positions and normals, as Sculta writes them.
  'dragonsBook.glb': 230,
  'duckbar.glb': 150,
  'fastCar.glb': 150,
  'ferrisCarParts.glb': 50,
  'ferrisKiosk.glb': 60,
  'ticketBooth.glb': 20,
  // The mall's stalls: the frame all eight share, and what each has of its own.
  'mallStalls.glb': 430,
  // The stall, its table and the carton sold there, and a heap of 54 chips, no two alike.
  'chipStall.glb': 104,
  // The three bottles of sauce there, fetched as she opens it.
  'sauceBottles.glb': 42,
  // Her walk-in wardrobe with ten hats, eight shirts, three skirts, four pairs of shoes and two bags in it.
  'wardrobe.glb': 540,
  // Seven foods, each in three or four bites.
  'flowerCrown.glb': 25,
  'foods.glb': 220,
  'gateArch.glb': 120,
  'glasses.glb': 160,
  // The hotel's three parts (`src/art/models/hotelKitSplit.ts`): a 28 m tower,
  // the furniture, stairs and chandelier of the rooms, and what other rooms borrow. About 36 bytes a
  // triangle, because nearly every edge is sharp and splits its vertices.
  'hotelOutside.glb': 175,
  'hotelShared.glb': 115,
  'hotelInside.glb': 450,
  // The hero with all five looks and a 2048 x 1024 face atlas.
  'keebKerb.glb': 1200,
  'keebKerbLow.glb': 300,
  'kid.glb': 150,
  // The library's two halves (`src/art/models/libraryKitSplit.ts`): the
  // building, its six turned columns a third of it; and the reading room's
  // furniture, books, owl, dragon and cat.
  'libraryBuilding.glb': 150,
  'libraryRoom.glb': 330,
  'libraryDen.glb': 100,
  'logFlume.glb': 260,
  'parachutePack.glb': 200,
  'petClothes.glb': 180,
  // Sculta writes 32-bit positions and normals.
  'petHats.glb': 60,
  // In the starting download, and quantized (`art/blend/glb_quantize.py`).
  'pets.glb': 112,
  'olderRoom.glb': 95,
  'selfiePhone.glb': 16,
  'shelfLamp.glb': 16,
  'picnicArea.glb': 220,
  'railRaceStation.glb': 170,
  'railwayTrackPieces.glb': 40,
  'reptileCases.glb': 180,
  // A hill of ice with a slide wound round it, the snow, the pool and an igloo's inside, its edges real blocks with their thickness (Jim, 31 Dec 2026). Loaded with the house only.
  'penguinHouseRoom.glb': 345,
  'penguinHouseOutside.glb': 170,
  // One penguin in its parts, a fish and a bucket.
  'penguins.glb': 70,
  // The penguin suit, and its hood, which the keepers wear as a hat.
  'penguinSuit.glb': 90,
  // Its stall of snow and ice.
  'penguinStall.glb': 60,
  // Its two keepers' warm coat.
  'keeperClothes.glb': 80,
  // A round building in many smooth sides, and eleven letters.
  'planetarium.glb': 220,
  'reptileCreatures.glb': 140,
  // One 19 m building with a continuous swept body, which cannot be instanced
  // (`docs/design/REPTILE-HOUSE.md`, "ASSET GROUPS").
  'reptileHouse.glb': 360,
  'reptileNoodle.glb': 160,
  'reptilePlants.glb': 180,
  'reptileStall.glb': 80,
  'santaHat.glb': 40,
  'kerbStones.glb': 12,
  'slideSteps.glb': 60,
  'spaceAlien.glb': 100,
  'spookyHouse.glb': 200,
  // Thirty-one props; the sandwich heap and tower, the rainbow and the toy
  // wheel are the heavy ones.
  'storyProps.glb': 480,
  // The snake is its own whole skin, where the others share one: 27 KB of it.
  'toyBalloons.glb': 125,
  'welcomeSign.glb': 150,
  // Sculta writes 32-bit positions and normals; each wheel is one mesh, placed twice.
  'wheelchair.glb': 160,
};

/** What is wrong with a model file's size, or null. */
export function overBudget(name: string, bytes: number): string | null {
  const budget = MODEL_BUDGET_KB[name];
  if (budget === undefined) return `${name} has no budget in scripts/lib/modelBudgets.mts`;
  return bytes <= budget * 1024 ? null : `${name} is ${(bytes / 1024).toFixed(1)} KB, over its ${budget} KB budget (scripts/lib/modelBudgets.mts)`;
}

/** The last line of a script that writes a model: prints its size, and fails the script if it is too big. */
export function holdToBudget(path: string): void {
  const name = basename(path);
  const bytes = statSync(resolve(path)).size;
  const wrong = overBudget(name, bytes);
  if (wrong) {
    console.error(`\n✗ ${wrong}\n`);
    process.exit(1);
  }
  console.log(`\n${name}: ${(bytes / 1024).toFixed(1)} KB, within its ${MODEL_BUDGET_KB[name]} KB budget\n`);
}
