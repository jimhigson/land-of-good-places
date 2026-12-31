/**
 * **Everything the shops sell whose model is fetched later, for Node.**
 *
 * For a check that builds the whole catalogue and no park. A park has all of it
 * from `eagerInteriors.mts`. Throws if the catalogue names a part not provided here.
 */
import './keebKerbPetBody.mts';
import * as chipStall from '../../src/art/models/chipStall.ts';
import * as penguinSuit from '../../src/art/models/penguinSuit.ts';
import { LAZY_BODIES } from '../../src/world/building/shops/catalogue.ts';
import { CHIP_STALL_MODEL } from '../../src/world/chipStall/model.ts';
import { PENGUIN_SUIT } from '../../src/world/penguinHouse/suit.ts';

if (!CHIP_STALL_MODEL.loaded) CHIP_STALL_MODEL.provide(chipStall);
if (!PENGUIN_SUIT.loaded) PENGUIN_SUIT.provide(penguinSuit);

const missing = LAZY_BODIES.filter((part) => part.loaded === null).map((part) => part.name);
if (missing.length > 0) throw new Error(`shopBodies: ${missing.join(', ')} not provided: add it to scripts/lib/shopBodies.mts`);
