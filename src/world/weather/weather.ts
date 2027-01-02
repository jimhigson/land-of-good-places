import { clamp01, lerp, Rng, smoothstep } from '../../core/mathUtils';
import { isChristmas, underTest } from '../../core/season';
import { SNOWBALLS_PATH } from '../../deepLinkPaths';
import { PARK_SEED } from '../parkManifest';
import { Bow } from './bow';

/**
 * **What the weather is** — the one owner of the question. Jim, 26 Dec 2026:
 * *"a whole system of weather ... sometimes a clear day, sometimes misty"*.
 *
 * Everything that changes with it reads {@link Weather.mix}: `DayNight` the sky,
 * the lights, the shadows and the haze; `show.ts` the rain and the umbrellas.
 *
 * **It is a function of the park clock**, not a state: the clock is cut into
 * spells {@link SPELL_DAYS} long, each spell's weather is drawn from the park's
 * own seed, and one eases into the next over {@link TURN_DAYS}. So a save comes
 * back to the weather it left, and the same park has the same weather.
 *
 * **Snow** falls now and then all year, about one spell in ten (Jim, 26 Dec
 * 2026: *"make snow happen naturally"*); it settles as it falls and melts in the
 * spell after. In Christmas week it falls and lies all the time, no spell is a
 * snowy one, and a rainy one is only cloudy. It never rains and snows at once.
 *
 * `?weather=` holds it at one kind for as long as the page is open, on any
 * link. Under a check it is always clear unless the link says otherwise, like
 * the season: what a check measures may not depend on when it looks.
 */
export type WeatherKind = 'clear' | 'sunny' | 'cloudy' | 'misty' | 'rainy' | 'snowy';
/** What a link may hold it at: any of them, or the sun just out on wet ground, or on snow half melted. */
type Held = WeatherKind | 'after-rain' | 'after-snow';

/** How much of each there is, 0..1. All nought is the park's ordinary clear day. */
export interface WeatherMix {
  /** Very sunny: hard shadows, rays. */
  sun: number;
  /** The sky covered: grey-blue, no sun disc, soft shadows. */
  cloud: number;
  mist: number;
  rain: number;
  /** How wet the ground is: up with the rain, and then {@link DRIES_DAYS} drying. */
  wet: number;
  /** How much snow falls. */
  snow: number;
  /** How much of it lies on the ground: see `lyingSnow.ts`. */
  lying: number;
}

/** The sun shining, with no cloud or rain in the way, 0..1: what the small rainbows in the spray go by. */
export function sunShines(mix: Readonly<WeatherMix>): number {
  return clamp01(1 - mix.cloud * 1.6) * (1 - mix.rain);
}

/** The sun back out over wet ground, 0..1: what the big rainbow and the steam go by. */
export function sunOnWet(mix: Readonly<WeatherMix>): number {
  return mix.wet * sunShines(mix);
}

const DRY = { rain: 0, wet: 0, snow: 0, lying: 0 } as const;
const KINDS: Readonly<Record<Held, Readonly<WeatherMix>>> = {
  clear: { ...DRY, sun: 0, cloud: 0, mist: 0 },
  sunny: { ...DRY, sun: 1, cloud: 0, mist: 0 },
  cloudy: { ...DRY, sun: 0, cloud: 0.85, mist: 0 },
  misty: { ...DRY, sun: 0, cloud: 0.4, mist: 1 },
  rainy: { ...DRY, sun: 0, cloud: 1, mist: 0.15, rain: 1, wet: 1 },
  snowy: { ...DRY, sun: 0, cloud: 0.85, mist: 0, snow: 1, lying: 1 },
  'after-rain': { ...DRY, sun: 0.7, cloud: 0, mist: 0, wet: 1 },
  'after-snow': { ...DRY, sun: 0.7, cloud: 0, mist: 0, lying: 0.5 },
};

/** How often each comes, out of the sum. */
const OFTEN: readonly (readonly [WeatherKind, number])[] = [
  ['clear', 30],
  ['sunny', 25],
  ['cloudy', 15],
  ['misty', 14],
  ['rainy', 16],
  ...(isChristmas() ? [] : [['snowy', 11] as const]),
];

/** One spell of weather, in park days: a little under one, so it wanders round the clock. */
const SPELL_DAYS = 0.9;
/** The end of a spell spent turning into the next, in park days. */
const TURN_DAYS = 0.2;
/** How long the ground takes to dry once the rain has gone, in park days. */
const DRIES_DAYS = 0.42;
/** How long snow takes to cover the ground once it falls in earnest, and to melt once its spell is over, in park days. */
const SETTLES_DAYS = 0.2;
const MELTS_DAYS = 0.36;
/** The fastest it may change, whatever the clock does (a developer link jumps it: `DayNight.setTimeOfDay`, `advanceToNextMorning`): the whole way in this many seconds. */
const CHANGES_IN = 8;

const ASKED: Readonly<Record<string, Held>> = {
  clear: 'clear',
  sunny: 'sunny',
  sun: 'sunny',
  cloudy: 'cloudy',
  cloud: 'cloudy',
  misty: 'misty',
  mist: 'misty',
  rainy: 'rainy',
  rain: 'rainy',
  'after-rain': 'after-rain',
  snowy: 'snowy',
  snow: 'snowy',
  'after-snow': 'after-snow',
};

/** The `?weather=` in `search`, or `null` where there is none that means anything; `/snowballs` brings its own snow. */
export function weatherAsked(search: string, path = ''): Held | null {
  return ASKED[new URLSearchParams(search).get('weather') ?? ''] ?? (path === SNOWBALLS_PATH ? 'snowy' : null);
}

/** The weather of the `spell`th spell of this park. The first is clear, and no two in a row are the same. */
export function weatherOfSpell(spell: number, seed: number = PARK_SEED): WeatherKind {
  let kind: WeatherKind = 'clear';
  // From a clear start every few spells, so asking about day 300 is not 300 draws.
  const start = Math.floor(spell / 16) * 16;
  for (let i = start + 1; i <= spell; i += 1) kind = draw(new Rng((seed * 7919 + i * 104729) >>> 0), kind);
  return kind;
}

function draw(rng: Rng, last: WeatherKind): WeatherKind {
  let total = 0;
  for (const [kind, often] of OFTEN) if (kind !== last) total += often;
  let at = rng.unit() * total;
  for (const [kind, often] of OFTEN) {
    if (kind === last) continue;
    at -= often;
    if (at < 0) return kind;
  }
  return 'clear';
}

export class Weather {
  /** The weather now, eased. Read it live; never write it. */
  readonly mix: WeatherMix = { ...KINDS.clear };
  /** Seconds of weather there have been, for all that falls, drifts or shimmers. It stops when the park is paused, as `elapsed` does not. */
  time = 0;

  readonly bow = new Bow();

  private readonly held: Held | null =
    (typeof location === 'undefined' ? null : weatherAsked(location.search ?? '', location.pathname)) ?? (underTest() ? 'clear' : null);
  private readonly wanted: WeatherMix = { ...KINDS.clear };
  private spell = -1;
  private before: WeatherKind = 'clear';
  private now: Held = 'clear';
  private next: Held = 'clear';
  private begun = false;

  /**
   * `clock` is the park's days and time of day together. `far`, 0..1, is a
   * show watched from far off (the fireworks): the mist lifts for it, and the
   * rain and snow go on. `unseen`: nobody is looking at
   * the park, so it may be changed at once.
   */
  update(dt: number, clock: number, far: number, unseen: boolean): void {
    this.time += dt;
    if (this.held) {
      this.now = this.next = this.held;
      this.aim(0, 0, KINDS[this.held].lying, far);
    } else {
      const spell = Math.floor(clock / SPELL_DAYS);
      if (spell !== this.spell) {
        this.spell = spell;
        this.before = spell > 0 ? weatherOfSpell(spell - 1) : 'clear';
        this.now = weatherOfSpell(spell);
        this.next = weatherOfSpell(spell + 1);
      }
      const into = clock - spell * SPELL_DAYS;
      const damp = this.before === 'rainy' && !isChristmas() ? 1 - smoothstep(0, DRIES_DAYS, into) : 0;
      const lies = this.now === 'snowy' ? smoothstep(0, SETTLES_DAYS, into) : this.before === 'snowy' ? 1 - smoothstep(0, MELTS_DAYS, into) : 0;
      this.aim(smoothstep(SPELL_DAYS - TURN_DAYS, SPELL_DAYS, into), damp, lies, far);
    }
    const most = this.begun && !unseen ? dt / CHANGES_IN : 1;
    this.begun = true;
    const { mix, wanted } = this;
    mix.sun = towards(mix.sun, wanted.sun, most);
    mix.cloud = towards(mix.cloud, wanted.cloud, most);
    mix.mist = towards(mix.mist, wanted.mist, most);
    // One waits for the other to have gone, whatever the clock did.
    mix.rain = towards(mix.rain, mix.snow > 0 ? 0 : wanted.rain, most);
    mix.snow = towards(mix.snow, mix.rain > 0 ? 0 : wanted.snow, most);
    mix.wet = towards(mix.wet, wanted.wet, most);
    mix.lying = towards(mix.lying, wanted.lying, most);
  }

  /** `damp` is how wet the last spell's rain has left the ground, and `lies` how much snow is on it. */
  private aim(turned: number, damp: number, lies: number, far: number): void {
    const from = KINDS[this.now];
    const to = KINDS[this.next];
    this.wanted.sun = lerp(from.sun, to.sun, turned);
    this.wanted.cloud = lerp(from.cloud, to.cloud, turned);
    this.wanted.mist = lerp(from.mist, to.mist, turned) * (1 - clamp01(far));
    // Snow has the sky covered before it and after it. Between it and rain, the one is over before the other begins.
    const snows = from.snow + to.snow > 0;
    const goes = snows ? 1 - smoothstep(0, 0.4, turned) : 1 - turned;
    const comes = snows ? smoothstep(0.6, 1, turned) : turned;
    this.wanted.rain = isChristmas() ? 0 : from.rain * goes + to.rain * comes;
    this.wanted.snow = isChristmas() ? 1 : from.snow * goes + to.snow * comes;
    this.wanted.lying = isChristmas() ? 1 : lies;
    // Still as wet as ever while the rain is going off: it dries from when it has gone.
    this.wanted.wet = isChristmas() ? 0 : Math.max(damp, from.wet, to.wet * turned);
  }
}

function towards(from: number, to: number, most: number): number {
  return Math.abs(to - from) <= most ? to : from + Math.sign(to - from) * most;
}
