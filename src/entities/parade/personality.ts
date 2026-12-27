/**
 * **What each kind of pet is like** — Jim, 25 Dec 2026 (#1057): *"Give them
 * different personalities so that some wonder about more than others, and some
 * fall in line more often than others as well."*
 *
 * It comes from the pet itself — its catalogue id — so a kitten is the same
 * kitten every time she plays. The ones she meets first are written out, far
 * enough apart that a six-year-old can tell which is which; anything else that
 * walks behind her is given one of the same characters by its id, for good.
 */
import type { InterestKind } from './interests';

export interface Personality {
  /** One word for it, for the instruments. */
  readonly name: string;
  /** How far from her it is happy to be, metres: it goes a little further now and then. */
  readonly roams: number;
  /** How far she has to walk before it thinks of falling in behind her, metres. */
  readonly joinAfter: number;
  /** How likely it is to fall in when it does think of it, 0 to 1: refused, it thinks again further on. */
  readonly joins: number;
  /** How likely it is to leave her line to look at something by the way, each time it passes one, 0 to 1. */
  readonly strays: number;
  /** How long it stays in her line once she has stopped, seconds. */
  readonly lingers: number;
  /** How fast it ambles, metres a second. */
  readonly pace: number;
  /** How long it stops at a spot: at least, and up to this much more, seconds. */
  readonly stays: number;
  readonly staysMore: number;
  /** How likely it is to give a little hop at what it has come to see, 0 to 1. */
  readonly hops: number;
  /** How likely it is to go and look at something, rather than just stroll, 0 to 1. */
  readonly curious: number;
  /** What it likes to look at: how much more than nothing, by kind. */
  readonly likes: Readonly<Record<InterestKind, number>>;
  /** A kind of thing it cannot tear itself away from: it stops there this many times as long. */
  readonly loves?: { readonly kind: InterestKind; readonly longer: number };
}

/** Off into the park, there and back again, and in no hurry to fall in. */
const EXPLORER: Personality = {
  name: 'explorer', roams: 10, joinAfter: 9, joins: 0.5, strays: 0.5, lingers: 0.5, pace: 2.6, stays: 1.6, staysMore: 2, hops: 0.45, curious: 0.85,
  likes: { flower: 0.5, tree: 0.6, amusement: 3, water: 2, animal: 1, child: 2, pet: 0.4, her: 0.2, thing: 1.5 },
};
/** Goes its own way, stops for ages, and comes when it feels like it. */
const ALOOF: Personality = {
  name: 'aloof', roams: 9, joinAfter: 11, joins: 0.35, strays: 0.4, lingers: 0.3, pace: 1.6, stays: 4, staysMore: 5, hops: 0.05, curious: 0.7,
  likes: { flower: 0.6, tree: 1.5, amusement: 0.5, water: 1.5, animal: 3, child: 0.3, pet: 0.7, her: 0.4, thing: 1 },
};
/** Never far from her, first into the line, looks up at her a lot. */
const SHADOW: Personality = {
  name: 'shadow', roams: 3.2, joinAfter: 4, joins: 1, strays: 0, lingers: 2.5, pace: 2.4, stays: 1.2, staysMore: 1.6, hops: 0.15, curious: 0.75,
  likes: { flower: 0.6, tree: 0.2, amusement: 0.3, water: 0.2, animal: 0.2, child: 0.4, pet: 1.5, her: 4, thing: 0.4 },
};
/** Bounces from flower to flower. */
const BOUNCER: Personality = {
  name: 'bouncer', roams: 6.5, joinAfter: 7, joins: 0.8, strays: 0.35, lingers: 1, pace: 3, stays: 0.9, staysMore: 1.6, hops: 0.85, curious: 0.85,
  likes: { flower: 5, tree: 0.6, amusement: 0.4, water: 0.5, animal: 0.6, child: 0.8, pet: 1, her: 0.6, thing: 0.5 },
};
/** Drifts slowly about and gazes up at things. */
const DREAMER: Personality = {
  name: 'dreamer', roams: 5, joinAfter: 9, joins: 0.65, strays: 0.2, lingers: 2, pace: 1.2, stays: 4, staysMore: 4, hops: 0.1, curious: 0.7,
  likes: { flower: 2, tree: 3, amusement: 1, water: 1, animal: 0.5, child: 0.3, pet: 0.3, her: 0.6, thing: 1 },
};
/** Friends with everybody: children, the other pets, her. */
const FRIENDLY: Personality = {
  name: 'friendly', roams: 7, joinAfter: 5, joins: 0.95, strays: 0.25, lingers: 1.5, pace: 2.8, stays: 1.4, staysMore: 2, hops: 0.5, curious: 0.9,
  likes: { flower: 0.4, tree: 1, amusement: 0.8, water: 0.5, animal: 2, child: 4, pet: 3, her: 2, thing: 0.4 },
};
/** Slow, close to the ground, and very happy where it is. */
const BASKER: Personality = {
  name: 'basker', roams: 4, joinAfter: 9, joins: 0.75, strays: 0.1, lingers: 3, pace: 1.1, stays: 5, staysMore: 6, hops: 0, curious: 0.65,
  likes: { flower: 1, tree: 2.5, amusement: 0.3, water: 2, animal: 2, child: 0.3, pet: 0.5, her: 1, thing: 1 },
};
/** Off to any water there is, and gazes into it for ages. */
const PADDLER: Personality = {
  name: 'paddler', roams: 8, joinAfter: 7, joins: 0.7, strays: 0.4, lingers: 1.2, pace: 1.6, stays: 1.8, staysMore: 2, hops: 0.4, curious: 0.9,
  likes: { flower: 0.5, tree: 0.3, amusement: 0.4, water: 12, animal: 1, child: 0.6, pet: 0.8, her: 1, thing: 0.4 },
  loves: { kind: 'water', longer: 3 },
};

/** Which kind of pet is which, by a word in its catalogue id: first match wins. */
const BY_KIND: readonly (readonly [RegExp, Personality])[] = [
  [/bunny/i, BOUNCER],
  [/kitten/i, ALOOF],
  [/mouse/i, SHADOW],
  [/puff/i, DREAMER],
  [/ripika/i, EXPLORER],
  [/biscuit/i, FRIENDLY],
  [/keebKerb/i, EXPLORER],
  [/snake|noodle/i, BASKER],
  [/star/i, DREAMER],
  [/axolotl/i, PADDLER],
];
const EVERYBODY: readonly Personality[] = [EXPLORER, ALOOF, SHADOW, BOUNCER, DREAMER, FRIENDLY, BASKER, PADDLER];

/** Which kinds play in bushes ({@link jumpsInBushes}): small, furry and quick. Not the snakes, the puff, the star or the axolotl. */
const IN_THE_BUSHES = /bunny|kitten|mouse|biscuit|ripika|keebKerb/i;

/** Is it in character for this one to jump in and out of a bush (`bushPlay.ts`)? */
export function jumpsInBushes(itemId: string): boolean {
  return IN_THE_BUSHES.test(itemId);
}

/** What the pet with this catalogue id is like: the same answer every time. */
export function personalityOf(itemId: string): Personality {
  for (const [kind, personality] of BY_KIND) if (kind.test(itemId)) return personality;
  return EVERYBODY[Math.floor(choiceStream(itemId)() * EVERYBODY.length)]!;
}

/**
 * **A companion's own stream of choices** (`PetWander`, `ParadeMember.choose`): numbers in
 * [0, 1), seeded by its uid, so which way one gets out of her way or where it
 * potters to is its own, and the same every time the same game is played.
 */
export function choiceStream(uid: string): () => number {
  let state = 0x811c9dc5;
  for (let i = 0; i < uid.length; i += 1) state = Math.imul(state ^ uid.charCodeAt(i), 0x01000193) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
