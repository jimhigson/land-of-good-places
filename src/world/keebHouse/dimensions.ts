/**
 * **Keeb-Kerb's house, in numbers: the one owner.** A leaf of plain numbers,
 * metres, which the model (`art/sculta/keeb_house.sculta`), its plot, its claim
 * and its door are all made from.
 *
 * Origin on the ground at the middle of the house, +Z out of the door, +Y up,
 * +X to the right of somebody looking at the door.
 */

/** The plaster dome: how far out at its foot, and how high. */
export const KEEB_HOUSE_DOME_RADIUS = 4;
export const KEEB_HOUSE_DOME_HEIGHT = 3.7;
/** The low ring of stone round its foot: the furthest out anything solid stands at her feet. */
export const KEEB_HOUSE_RING_RADIUS = 4.45;
export const KEEB_HOUSE_RING_HEIGHT = 0.36;

/** The thick arch round the door: half its width, its top, and its front. */
export const KEEB_HOUSE_ARCH_HALF = 1.7;
export const KEEB_HOUSE_ARCH_HEIGHT = 3.25;
export const KEEB_HOUSE_ARCH_FRONT_Z = 4.85;
/** The doorway in it, and where the shut door hangs. */
export const KEEB_HOUSE_DOOR_HALF = 1.05;
export const KEEB_HOUSE_DOOR_HEIGHT = 2.5;
export const KEEB_HOUSE_DOOR_Z = 4.2;
/** How far back the open doorway goes before the lit wall the other side of it. */
export const KEEB_HOUSE_HALL_Z = 1.95;

/** The chimney's middle, and its top. */
export const KEEB_HOUSE_CHIMNEY_X = -1.75;
export const KEEB_HOUSE_CHIMNEY_Z = -0.35;
export const KEEB_HOUSE_TOP_Y = 5.05;

/** Just out from the window, in the dome's right cheek: where its light falls from (x, y, z). */
export const KEEB_HOUSE_WINDOW_LIGHT = [4.1, 1.9, 2.8] as const;

/** How far the house goes on under its own ground line, for the planet's curve. */
export const KEEB_HOUSE_SKIRT = 0.5;

/** The plot's footprint, and everything drawn, grass and all, from the middle. */
export const KEEB_HOUSE_FOOTPRINT_RADIUS = 5.15;
export const KEEB_HOUSE_BOUNDING_RADIUS = 5.4;
