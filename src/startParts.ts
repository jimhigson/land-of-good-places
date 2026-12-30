import { ARCADE_EXTERIOR_GLB } from './world/arcade/exteriorModel';
import { CASTLE_SHOW_GLB } from './world/building/castleShow/props';
import { CHIP_STALL_MODEL } from './world/chipStall/model';
import { CRUISER_CAR_MODEL } from './world/coaster/cruiserCarModel';
import { CRUISER_STATION_MODEL } from './world/coaster/cruiserStationModel';
import { FAST_COASTER_PART } from './world/fastCoaster/part';
import { FERRIS_KIOSK_MODEL } from './minigames/ferrisWheel/kioskModel';
import { KEEB_HOUSE_MODEL } from './world/keebHouse/model';
import type { LazyPart } from './world/LazyPart';
import { LOG_FLUME_PART } from './world/flume/part';
import { PICNIC_AREA_GLB } from './art/models/picnicArea';
import { PLANETARIUM_EXTERIOR_GLB } from './world/planetarium/exteriorModel';
import { REPTILE_HOUSE_EXTERIOR_GLB } from './world/reptileHouse/exteriorModel';
import { SLIDE_STEPS_GLB } from './art/models/slideSteps';
import { SPOOKY_HOUSE_MODEL } from './world/spookyHouse/model';
import { TICKET_BOOTH_MODEL } from './world/ticketBooth/model';
import { WEATHER_PART } from './world/weather/part';
import { WELCOME_SIGN_MODEL } from './world/entrance/welcomeSignModel';
import { WHEELCHAIR_GLB } from './art/models/wheelchair';

/**
 * **What the park is built with, and so waited for before it opens**
 * (`main.ts`'s `loadGame`), beside the game itself, the physics engine and the
 * far shapes. What can come after she is in the park is in
 * `world/laterParts.ts` instead, and `check:boot-chunk` is red if any of that
 * is in here.
 */
export const START_PARTS: readonly LazyPart<unknown>[] = [
  CRUISER_CAR_MODEL,
  CRUISER_STATION_MODEL,
  FERRIS_KIOSK_MODEL,
  TICKET_BOOTH_MODEL,
  SPOOKY_HOUSE_MODEL,
  KEEB_HOUSE_MODEL,
  CHIP_STALL_MODEL,
  WELCOME_SIGN_MODEL,
  WHEELCHAIR_GLB,
  ARCADE_EXTERIOR_GLB,
  PLANETARIUM_EXTERIOR_GLB,
  REPTILE_HOUSE_EXTERIOR_GLB,
  PICNIC_AREA_GLB,
  FAST_COASTER_PART,
  LOG_FLUME_PART,
  WEATHER_PART,
  SLIDE_STEPS_GLB,
  CASTLE_SHOW_GLB,
];
