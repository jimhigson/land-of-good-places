import { PARK_LATITUDE } from '../stars/compass';
import { SKY_DATE, meridianAt, meridianRa, realMoment, sunHeight } from '../stars/starTime';

/**
 * **Where on Earth the show's sky is seen from**: one of the {@link SKY_PLACES}
 * she picks, or where she is.
 *
 * Where she is stays in here and on the device. It is asked for only when she
 * presses "Where I am", rounded to a whole degree the moment it arrives, and
 * never kept, sent, saved, logged or put in the address bar.
 */
export interface SkyPlace {
  /** Degrees north and east. */
  readonly latitude: number;
  readonly longitude: number;
  /** After "as they look from ": `Japan`, `where you are`. */
  readonly from: string;
  /** Only a guess at where she is, by the clock. */
  readonly rough?: true;
}

export type SkyPlaceId = 'britain' | 'egypt' | 'india' | 'japan' | 'kenya' | 'brazil' | 'australia' | 'newYork' | 'sanFrancisco' | 'northPole' | 'southPole';

export const SKY_PLACES: Readonly<Record<SkyPlaceId, SkyPlace & { readonly name: string }>> = {
  britain: { name: 'Britain', from: 'Britain', latitude: PARK_LATITUDE, longitude: -1 },
  egypt: { name: 'Egypt', from: 'Egypt', latitude: 30, longitude: 31 },
  india: { name: 'India', from: 'India', latitude: 27, longitude: 78 },
  japan: { name: 'Japan', from: 'Japan', latitude: 35, longitude: 139 },
  kenya: { name: 'Kenya', from: 'Kenya', latitude: -1, longitude: 37 },
  brazil: { name: 'Brazil', from: 'Brazil', latitude: -23, longitude: -43 },
  australia: { name: 'Australia', from: 'Australia', latitude: -34, longitude: 151 },
  newYork: { name: 'New York', from: 'New York', latitude: 41, longitude: -74 },
  sanFrancisco: { name: 'San Francisco', from: 'San Francisco', latitude: 38, longitude: -122 },
  northPole: { name: 'North Pole', from: 'the North Pole', latitude: 90, longitude: 0 },
  southPole: { name: 'South Pole', from: 'the South Pole', latitude: -90, longitude: 0 },
};

export const isSkyPlaceId = (value: unknown): value is SkyPlaceId => typeof value === 'string' && Object.hasOwn(SKY_PLACES, value);

/** Half past eleven at night by the sun there: the show's hour, when it is not dark there now. */
const SHOW_CLOCK = 23.5 / 24;
/** The sun this far below the ground is a dark sky, radians. */
const DARK = (-12 * Math.PI) / 180;

/** The sky over a place: which way it is turned, and whether that is this very minute or tonight. */
export function skyOver(place: SkyPlace, moment: Date | null = realMoment()): { readonly meridian: number; readonly now: boolean } {
  if (moment) {
    const meridian = meridianAt(moment, place.longitude);
    if (sunHeight(moment, meridian, place.latitude) < DARK) return { meridian, now: true };
  }
  return { meridian: meridianRa(moment ?? SKY_DATE, SHOW_CLOCK), now: false };
}

// ------------------------------------------------------------- where she is

/** Seconds the browser has to say, once it is allowed to; and in all, with its own question on the screen. */
const ANSWER_SECONDS = 5;
const ASKING_SECONDS = 8;

/**
 * Asks the browser, roughly, once. Gives its answer, or after a refusal, a
 * failure or too long, a guess from the device's clock. Never fails.
 */
export function whereSheIs(): Promise<SkyPlace> {
  return new Promise((resolve) => {
    let done = false;
    const answer = (place: SkyPlace): void => {
      if (done) return;
      done = true;
      clearTimeout(late);
      resolve(place);
    };
    const guess = (): void => answer(guessFromClock());
    const late = setTimeout(guess, ASKING_SECONDS * 1000);
    const asker = typeof navigator === 'undefined' ? undefined : navigator.geolocation;
    if (!asker) {
      guess();
      return;
    }
    try {
      asker.getCurrentPosition(({ coords }) => answer(placeAt(coords.latitude, coords.longitude)), guess, {
        enableHighAccuracy: false,
        timeout: ANSWER_SECONDS * 1000,
        maximumAge: 24 * 60 * 60 * 1000,
      });
    } catch {
      guess();
    }
  });
}

/** Where she is, to a whole degree: about a hundred kilometres, and the stars look no different. */
export function placeAt(latitude: number, longitude: number): SkyPlace {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return guessFromClock();
  return { latitude: Math.round(latitude), longitude: Math.round(longitude), from: 'where you are' };
}

/** How far north each part of the world's time zones mostly is, and those that are not where the rest are. */
const REGIONS: Readonly<Record<string, number>> = { Europe: 50, Asia: 28, Africa: 5, America: 38, Australia: -32, Pacific: -18, Indian: -10, Atlantic: 35, Arctic: 78, Antarctica: -75 };
const ZONES: readonly (readonly [RegExp, number])[] = [
  [/London|Dublin|Belfast|Jersey|Guernsey|Isle_of_Man/, 52],
  [/Stockholm|Oslo|Helsinki|Reykjavik|Tallinn|Riga/, 60],
  [/Madrid|Lisbon|Rome|Athens|Malta|Istanbul|Sofia|Tirane/, 40],
  [/Cairo|Tripoli|Algiers|Tunis|Casablanca/, 31],
  [/Johannesburg|Maputo|Harare|Windhoek|Gaborone|Maseru|Mbabane|Lusaka/, -25],
  [/Singapore|Kuala|Jakarta|Makassar|Jayapura|Brunei|Colombo/, 0],
  [/Bangkok|Ho_Chi_Minh|Saigon|Manila|Phnom|Vientiane|Yangon/, 14],
  [/Moscow|Yekaterinburg|Novosibirsk|Omsk|Krasnoyarsk|Irkutsk|Yakutsk/, 56],
  [/Tokyo|Seoul/, 36],
  [/Sao_Paulo|Santiago|Buenos|Argentina|Montevideo|Asuncion|Punta_Arenas/, -30],
  [/Lima|Bahia|Fortaleza|Recife|Belem|Manaus|La_Paz|Cuiaba|Campo_Grande|Porto_Velho/, -10],
  [/Bogota|Caracas|Guayaquil|Panama|Guyana|Costa_Rica/, 5],
  [/Mexico|Havana|Puerto_Rico|Santo_Domingo|Guatemala|Jamaica|Cancun/, 19],
  [/Anchorage|Juneau|Nome|Iqaluit|Yellowknife|Whitehorse/, 62],
  [/Darwin|Brisbane|Lindeman/, -20],
  [/Auckland|Chatham/, -38],
  [/Honolulu|Guam/, 18],
];

/** Which way round the world her clock says she is, and how far north its zone mostly lies; or Britain. */
export function guessFromClock(zone = zoneName(), minutesBehind = zoneOffset()): SkyPlace {
  const region = REGIONS[zone.split('/')[0] ?? ''];
  const latitude = ZONES.find(([names]) => names.test(zone))?.[1] ?? region;
  if (latitude === undefined || !zone.includes('/') || !Number.isFinite(minutesBehind)) return { ...SKY_PLACES.britain, from: 'where you are', rough: true };
  return { latitude, longitude: Math.round(-minutesBehind / 4), from: 'where you are', rough: true };
}

function zoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
}

/** Minutes behind Greenwich in the months with no summer time. */
const zoneOffset = (): number => Math.max(new Date(2026, 0, 1).getTimezoneOffset(), new Date(2026, 6, 1).getTimezoneOffset());
