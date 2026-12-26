/**
 * **Which way is north in the park** — the one owner.
 *
 * The sun comes up along +X (`DayNight.applyLook`), so +X is east, and north is
 * therefore **-Z**. The game's camera looks towards -X -Z: north-west. The stars
 * (`starTime.ts`) and the park map's compass both ask here.
 *
 * **What it costs:** the game's sun leans towards -Z at noon, and in Britain the
 * midday sun is in the south. The two cannot both be right without the sun
 * rising in the west or the stars going round backwards; rising in the east and
 * setting in the west is what she can see for herself, so that is what is true.
 */
export const EAST = { x: 1, z: 0 } as const;
export const NORTH = { x: 0, z: -1 } as const;

/** Where in the world the park's sky is seen from: the middle of Britain, degrees north. */
export const PARK_LATITUDE = 52;
