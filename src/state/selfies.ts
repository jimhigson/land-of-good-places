import type { RideKind } from '../selfie/rideSeat';
import type { Secret } from './secrets';
import { gameStore } from './store';

/**
 * What there must be for a photo to be this one:
 * - `seen`: any of these, by name in the scene, really showing in it: in the frame, not hidden, and at least `share` of
 *   the whole picture (`selfie/inPhoto.ts` judges it, the same way for all). A `sight` stands still, and with one close by
 *   she holds the phone so that it shows beside her face;
 * - `on`: she is on that ride;
 * - `being`: how she or the park is just then.
 */
export type SelfieNeeds =
  | { readonly seen: readonly string[]; readonly share: number; readonly sight?: true }
  | { readonly on: RideKind }
  | { readonly being: SelfieBeing };
export type SelfieBeing = 'red' | 'up in space' | 'in the snow';

/** A selfie with a place on the Selfies page. Unlike a secret's its name says from the start what to take; its `hint` says where. */
export interface SelfieCard extends Secret {
  readonly needs: SelfieNeeds;
}

/**
 * **The Selfies page of the Cute-o-dex** (Jim, 31 Dec 2026: *"let's make selfies its own category in the cute-o-dex, for
 * selfies taken at different locations and with different things, not as secrets"*). The one list: a new place in the
 * park is a line here and nothing else.
 *
 * The first two were secrets until then, and keep their ids: whoever had found them has them here.
 */
export const SELFIES: readonly SelfieCard[] = [
  { id: 'selfie.parkSign', name: 'With the park sign', icon: 'sign', hint: 'It stands just inside the gate.', done: 'You and the park sign!', needs: { seen: ['welcome-sign', 'park-gate-arch'], share: 0.012, sight: true } },
  { id: 'selfie.castle', name: 'With the castle', icon: 'castle', hint: 'Stand outside it, so its towers show.', done: 'You and the castle!', needs: { seen: ['anchor:building'], share: 0.03, sight: true } },
  { id: 'selfie.fountain', name: 'With the fountain', icon: 'drop', hint: 'It splashes in the middle of the park.', done: 'You and the fountain!', needs: { seen: ['fountain'], share: 0.02, sight: true } },
  { id: 'selfie.owl', name: 'With the owl', icon: 'owl', hint: 'She works in the library.', done: 'You and the library owl!', needs: { seen: ['library.owl'], share: 0.008, sight: true } },
  { id: 'selfie.pet', name: 'With a pet', icon: 'paw', hint: 'Take a little friend along with you.', done: 'You and your pet!', needs: { seen: ['parade'], share: 0.01 } },
  { id: 'selfie.friend', name: 'With another child', icon: 'kid', hint: 'Find somebody to stand near.', done: 'You and a friend!', needs: { seen: ['npcs'], share: 0.01 } },
  { id: 'selfie.wheel', name: 'On the big wheel', icon: 'ferris', hint: 'Take it from your seat, going round.', done: 'You on the big wheel!', needs: { on: 'ferris' } },
  { id: 'selfie.space', name: 'Up in space', icon: 'rocket', hint: 'The big wheel goes very, very high.', done: 'You, up with the stars!', needs: { being: 'up in space' } },
  { id: 'selfie.skyride', name: 'On the Skyride', icon: 'cart', hint: 'Take it from your cart, up in the air.', done: 'You on the Skyride!', needs: { on: 'skyride' } },
  { id: 'selfie.train', name: 'On the train', icon: 'train', hint: 'Hop on at a station.', done: 'You on the train!', needs: { on: 'train' } },
  { id: 'selfie.slide', name: 'Going down a slide', icon: 'slide', hint: 'Be quick, before you get to the bottom!', done: 'You, whooshing down!', needs: { on: 'slide' } },
  { id: 'selfie.dodgem', name: 'In a dodgem', icon: 'car', hint: 'Take it while you drive.', done: 'You in your dodgem!', needs: { on: 'dodgems' } },
  { id: 'selfie.tortoise', name: 'On the tortoise', icon: 'turtle', hint: 'He gives slow rides in the Reptile House.', done: 'You on the tortoise!', needs: { on: 'tortoise' } },
  { id: 'selfie.snow', name: 'In the snow', icon: 'snowball', hint: 'Wait for a white day, and go outside.', done: 'You in the snow!', needs: { being: 'in the snow' } },
  { id: 'secret.spicyChips', name: 'With a red face', icon: 'hotChilli', hint: 'Eat chips with spicy sauce first.', done: 'You with a hot, hot face!', needs: { being: 'red' } },
  { id: 'secret.sparklySelfie', name: 'With fireworks', icon: 'firework', hint: 'Watch the show from the picnic, at night.', done: 'You and the fireworks!', needs: { seen: ['fireworks:sparks'], share: 0.004 } },
];

const has = (id: string): boolean => gameStore.get().collection[id]?.discovered === true;

/** What of the park to look for in a photo: only what she has none with yet. */
export function selfiesToLookFor(): readonly { readonly id: string; readonly seen: readonly string[]; readonly share: number }[] {
  return SELFIES.flatMap(({ id, needs }) => ('seen' in needs && !has(id) ? [{ id, ...needs }] : []));
}

/** What stands still in the park that she may want in the picture, by name in the scene. */
export const SIGHTS: readonly string[] = SELFIES.flatMap(({ needs }) => ('seen' in needs && needs.sight ? needs.seen : []));

/** There is a photo of her: into the book with every one it is, the first time. */
export function selfieTaken(photo: { readonly on: RideKind | null; readonly being: readonly SelfieBeing[]; readonly seen: readonly string[] }): void {
  for (const { id, name, needs } of SELFIES) {
    const is = 'seen' in needs ? photo.seen.includes(id) : 'on' in needs ? photo.on === needs.on : photo.being.includes(needs.being);
    if (is && !has(id)) gameStore.collect(id, name, 'selfie', 'shelf');
  }
}

/** Into the book without a photo, for a developer's link. */
export function grantSelfie(id: string): void {
  const card = SELFIES.find((one) => one.id === id);
  if (card && !has(id)) gameStore.collect(id, card.name, 'selfie', 'shelf');
}
