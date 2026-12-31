/**
 * **Every lazy room, furnished up front — for Node.**
 *
 * In the browser each interior's furnishings are a lazy chunk fetched when she
 * walks in (`src/world/interiors.ts`). A headless check builds the whole park
 * in one synchronous constructor and then measures every room in it, so here
 * every one of those chunks is imported statically and handed over before any
 * building is constructed: the building finds its room already loaded and
 * furnishes it in its constructor, exactly as it did before rooms were lazy.
 *
 * **Import this before anything that builds a building** — `park-harness.mts`
 * does, as its first import after the canvas. It throws if `LAZY_INTERIORS`
 * names a room this file does not provide, so a room added to the list without
 * a line here fails every headless check at once rather than leaving them
 * measuring an empty shell.
 */
// Keeb-Kerb's body first (#799): the hotel's statues and beds build every
// companion, and the arcade's wild one is a Keeb-Kerb, so a room furnished
// here before that body is provided would throw.
import './keebKerbPetBody.mts';
import '../../src/art/models/foods.ts';
// The hotel's pets' wardrobe hangs these on its rail as it is built.
import * as petClothesKit from '../../src/art/models/petClothesKit.ts';
import { PET_CLOTHES } from '../../src/art/models/petClothes.ts';
import { ARCADE_ROOM, CASTLE_INTERIOR, FERRIS_SHOW, FIREWORKS_SHOW, HOTEL_INTERIOR, LAZY_INTERIORS, LIBRARY_ROOM, REPTILE_HALL } from '../../src/world/interiors.ts';
import { LAZY_BODIES } from '../../src/world/building/shops/catalogue.ts';
import * as reptileHall from '../../src/world/reptileHouse/hall.ts';
import * as ferrisShow from '../../src/world/ferrisWheel/show.ts';
import * as fireworksShow from '../../src/world/fireworks/show.ts';
import * as libraryRoom from '../../src/world/library/room.ts';
import * as arcadeRoom from '../../src/world/arcade/room.ts';
import * as hotelInterior from '../../src/world/hotel/interior.ts';
import * as castleInterior from '../../src/world/building/castleInterior.ts';
import * as cruiserCar from '../../src/art/models/cruiserCar.ts';
import { CRUISER_CAR_MODEL } from '../../src/world/coaster/cruiserCarModel.ts';
import * as cruiserStation from '../../src/art/models/cruiserStation.ts';
import { CRUISER_STATION_MODEL } from '../../src/world/coaster/cruiserStationModel.ts';
import * as ferrisKiosk from '../../src/art/models/ferrisKiosk.ts';
import * as ticketBooth from '../../src/art/models/ticketBooth.ts';
import { TICKET_BOOTH_MODEL } from '../../src/world/ticketBooth/model.ts';
import { FERRIS_KIOSK_MODEL } from '../../src/minigames/ferrisWheel/kioskModel.ts';
import * as keebHouse from '../../src/art/models/keebHouse.ts';
import { KEEB_HOUSE_MODEL } from '../../src/world/keebHouse/model.ts';
import * as chipStall from '../../src/art/models/chipStall.ts';
import * as sauceBottles from '../../src/art/models/sauceBottles.ts';
import { CHIP_STALL_MODEL, SAUCE_BOTTLES } from '../../src/world/chipStall/model.ts';
import * as spookyHouse from '../../src/art/models/spookyHouse.ts';
import { SPOOKY_HOUSE_MODEL } from '../../src/world/spookyHouse/model.ts';
import * as welcomeSign from '../../src/art/models/welcomeSign.ts';
import { WELCOME_SIGN_MODEL } from '../../src/world/entrance/welcomeSignModel.ts';
import { WHEELCHAIR_GLB } from '../../src/art/models/wheelchair.ts';
import * as penguinRoom from '../../src/world/penguinHouse/room.ts';
import * as penguinSuit from '../../src/art/models/penguinSuit.ts';
import { PENGUIN_SUIT } from '../../src/world/penguinHouse/suit.ts';
import * as planetariumRoom from '../../src/world/planetarium/room.ts';
import { PLANETARIUM_EXTERIOR_GLB } from '../../src/world/planetarium/exteriorModel.ts';
import { PENGUIN_ROOM, PLANETARIUM_ROOM } from '../../src/world/interiors.ts';
import * as starData from '../../src/world/stars/starData.ts';
import { STAR_DATA } from '../../src/world/stars/catalogue.ts';
import { ARCADE_EXTERIOR_GLB } from '../../src/world/arcade/exteriorModel.ts';
import { REPTILE_HOUSE_EXTERIOR_GLB } from '../../src/world/reptileHouse/exteriorModel.ts';
import { TOY_BALLOONS_GLB } from '../../src/art/models/balloons.ts';
import { GLASSES_GLB } from '../../src/art/models/glasses.ts';
import * as logFlume from '../../src/world/flume/LogFlume.ts';
import { LOG_FLUME_PART } from '../../src/world/flume/part.ts';
import * as fastCoaster from '../../src/world/fastCoaster/FastCoaster.ts';
import { FAST_COASTER_PART } from '../../src/world/fastCoaster/part.ts';
import * as weatherShow from '../../src/world/weather/show.ts';
import { WEATHER_PART } from '../../src/world/weather/part.ts';
import { PICNIC_AREA_GLB } from '../../src/art/models/picnicArea.ts';
import { CASTLE_SHOW_GLB } from '../../src/world/building/castleShow/props.ts';
import { SLIDE_STEPS_GLB } from '../../src/art/models/slideSteps.ts';
import * as parachuteKit from '../../src/world/balloon/parachuteKit.ts';
import { PARACHUTE } from '../../src/world/balloon/parachutePart.ts';

PET_CLOTHES.provide(petClothesKit);
REPTILE_HALL.provide(reptileHall);
FERRIS_SHOW.provide(ferrisShow);
FIREWORKS_SHOW.provide(fireworksShow);
LIBRARY_ROOM.provide(libraryRoom);
ARCADE_ROOM.provide(arcadeRoom);
PENGUIN_SUIT.provide(penguinSuit);
PENGUIN_ROOM.provide(penguinRoom);
PLANETARIUM_ROOM.provide(planetariumRoom);
STAR_DATA.provide(starData);
HOTEL_INTERIOR.provide(hotelInterior);
CASTLE_INTERIOR.provide(castleInterior);
// Not interiors, but lazy the same way: the Sky Cruiser's car and station, the
// park's own ferris ticket kiosk, the spooky house's outside and the welcome
// sign, which `new World` builds.
CRUISER_CAR_MODEL.provide(cruiserCar);
CRUISER_STATION_MODEL.provide(cruiserStation);
FERRIS_KIOSK_MODEL.provide(ferrisKiosk);
TICKET_BOOTH_MODEL.provide(ticketBooth);
SPOOKY_HOUSE_MODEL.provide(spookyHouse);
KEEB_HOUSE_MODEL.provide(keebHouse);
CHIP_STALL_MODEL.provide(chipStall);
SAUCE_BOTTLES.provide(sauceBottles);
WELCOME_SIGN_MODEL.provide(welcomeSign);
// The rollercoaster and the log flume, which `new World` stands on their plots.
LOG_FLUME_PART.provide(logFlume);
FAST_COASTER_PART.provide(fastCoaster);
WEATHER_PART.provide(weatherShow);
// The balloon's parachute jump and its pack.
PARACHUTE.provide(parachuteKit);

// The model files (`GLASSES_GLB` and its like) are read from the disk, so they
// are always here (`src/core/modelFile.ts`); asked below all the same.
const missing = [...LAZY_INTERIORS, ...LAZY_BODIES, WEATHER_PART, CRUISER_CAR_MODEL, CRUISER_STATION_MODEL, FERRIS_KIOSK_MODEL, TICKET_BOOTH_MODEL, SPOOKY_HOUSE_MODEL, KEEB_HOUSE_MODEL, CHIP_STALL_MODEL, SAUCE_BOTTLES, WELCOME_SIGN_MODEL, WHEELCHAIR_GLB, ARCADE_EXTERIOR_GLB, PLANETARIUM_EXTERIOR_GLB, REPTILE_HOUSE_EXTERIOR_GLB, GLASSES_GLB, TOY_BALLOONS_GLB, PICNIC_AREA_GLB, SLIDE_STEPS_GLB, CASTLE_SHOW_GLB, PARACHUTE, FAST_COASTER_PART, LOG_FLUME_PART].filter((part) => part.loaded === null).map((part) => part.name);
if (missing.length > 0) {
  throw new Error(`eagerInteriors: ${missing.join(', ')} not provided — add it to scripts/lib/eagerInteriors.mts`);
}
