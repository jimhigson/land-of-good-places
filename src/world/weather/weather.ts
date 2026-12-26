import { clamp01, lerp, Rng, smoothstep } from '../../core/mathUtils';
import { isChristmas, underTest } from '../../core/season';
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
 * **With the snow**: in Christmas week what falls is snow, all the time
 * (`Snowfall.ts`), and a rainy spell is only a cloudy one. Never both.
 *
 * `?weather=` holds it at one kind for as long as the page is open, on any
 * link. Under a check it is always clear unless the link says otherwise, like
 * the season: what a check measures may not depend on when it looks.
 */
export type WeatherKind = 'clear' | 'sunny' | 'cloudy' | 'misty' | 'rainy';
/** What a link may hold it at: any of them, or the sun just out on wet ground. */
type Held = WeatherKind | 'after-rain';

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
}

/** The sun shining, with no cloud or rain in the way, 0..1: what the small rainbows in the spray go by. */
export function sunShines(mix: Readonly<WeatherMix>): number {
  return clamp01(1 - mix.cloud * 1.6) * (1 - mix.rain);
}

/** The sun back out over wet ground, 0..1: what the big rainbow and the steam go by. */
export function sunOnWet(mix: Readonly<WeatherMix>): number {
  return mix.wet * sunShines(mix);
}

const KINDS: Readonly<Record<Held, Readonly<WeatherMix>>> = {
  clear: { sun: 0, cloud: 0, mist: 0, rain: 0, wet: 0 },
  sunny: { sun: 1, cloud: 0, mist: 0, rain: 0, wet: 0 },
  cloudy: { sun: 0, cloud: 0.85, mist: 0, rain: 0, wet: 0 },
  misty: { sun: 0, cloud: 0.4, mist: 1, rain: 0, wet: 0 },
  rainy: { sun: 0, cloud: 1, mist: 0.15, rain: 1, wet: 1 },
  'after-rain': { sun: 0.7, cloud: 0, mist: 0, rain: 0, wet: 1 },
};

/** How often each comes, out of the sum. */
const OFTEN: readonly (readonly [WeatherKind, number])[] = [
  ['clear', 30],
  ['sunny', 25],
  ['cloudy', 15],
  ['misty', 14],
  ['rainy', 16],
];

/** One spell of weather, in park days: a little under one, so it wanders round the clock. */
const SPELL_DAYS = 0.9;
/** The end of a spell spent turning into the next, in park days. */
const TURN_DAYS = 0.2;
/** How long the ground takes to dry once the rain has gone, in park days. */
const DRIES_DAYS = 0.42;
/** The fastest it may change, whatever the clock does ("Next day" jumps it): the whole way in this many seconds. */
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
};

/** The `?weather=` in `search`, or `null` where there is none that means anything. */
export function weatherAsked(search: string): Held | null {
  return ASKED[new URLSearchParams(search).get('weather') ?? ''] ?? null;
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
    weatherAsked(typeof location === 'undefined' ? '' : (location.search ?? '')) ?? (underTest() ? 'clear' : null);
  private readonly wanted: WeatherMix = { ...KINDS.clear };
  private spell = -1;
  private before: WeatherKind = 'clear';
  private now: Held = 'clear';
  private next: Held = 'clear';
  private begun = false;

  /**
   * `clock` is the park's days and time of day together; `quiet`, 0..1, is a
   * show that wants a clear sky (the fireworks). `unseen`: nobody is looking at
   * the park, so it may be changed at once.
   */
  update(dt: number, clock: number, quiet: number, unseen: boolean): void {
    this.time += dt;
    if (this.held) {
      this.now = this.next = this.held;
      this.aim(0, 0, quiet);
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
      this.aim(smoothstep(SPELL_DAYS - TURN_DAYS, SPELL_DAYS, into), damp, quiet);
    }
    const most = this.begun && !unseen ? dt / CHANGES_IN : 1;
    this.begun = true;
    const { mix, wanted } = this;
    mix.sun = towards(mix.sun, wanted.sun, most);
    mix.cloud = towards(mix.cloud, wanted.cloud, most);
    mix.mist = towards(mix.mist, wanted.mist, most);
    mix.rain = towards(mix.rain, wanted.rain, most);
    mix.wet = towards(mix.wet, wanted.wet, most);
  }

  /** `damp` is how wet the last spell's rain has left the ground. */
  private aim(turned: number, damp: number, quiet: number): void {
    const from = KINDS[this.now];
    const to = KINDS[this.next];
    const there = 1 - clamp01(quiet);
    this.wanted.sun = lerp(from.sun, to.sun, turned) * there;
    this.wanted.cloud = lerp(from.cloud, to.cloud, turned) * there;
    this.wanted.mist = lerp(from.mist, to.mist, turned) * there;
    this.wanted.rain = isChristmas() ? 0 : lerp(from.rain, to.rain, turned) * there;
    // Still as wet as ever while the rain is going off: it dries from when it has gone.
    this.wanted.wet = isChristmas() ? 0 : Math.max(damp, from.wet, to.wet * turned);
  }
}

function towards(from: number, to: number, most: number): number {
  return Math.abs(to - from) <= most ? to : from + Math.sign(to - from) * most;
}
