/**
 * **What the fireworks show is made of**, as one lazy chunk (`world/interiors.ts`'s
 * `FIREWORKS_SHOW`): the programme, its sparks, sounds, camera shots and the
 * children watching. The picnic area stays in the boot; this is fetched as she
 * comes near it (`FireworksShow.ts`).
 */
export { LAST_BURST_AT, SHELLS, SHOTS, SHOW_SECONDS, shotStart } from './programme';
export { frameShot } from './shots';
export { FireworksSounds } from './sounds';
export { buildSparks, CLIMB_SECONDS } from './sparks';
export { WatchingCrowd } from './WatchingCrowd';
