import { PALETTE } from '../../../core/palette';

/**
 * What the parts of `art/sculta/castle_show.sculta` are painted: a part is
 * `thing_colour`, and the second word is one of these. `cloth` is the one that
 * differs from piece to piece (a plume, a tabard): its colour is given where
 * the thing is stood.
 */
export const SHOW_COLOURS = {
  steel: 0xb4c3da,
  dark: 0x8796b8,
  pale: 0xe3eaf6,
  gold: PALETTE.liftFrame,
  ink: PALETTE.ink,
  wood: PALETTE.woodDark,
  stone: PALETTE.stoneGrey,
  fur: 0xb9aebd,
  pink: PALETTE.trampolineRim,
  cream: PALETTE.signBoard,
  ruby: 0xe0566a,
  sky: PALETTE.buildingRoofDeep,
  fire: 0xffa62e,
  ember: 0xfff08a,
  /** Given per knight, as the cloth is. */
  skin: 0xffffff,
  cloth: 0xffffff,
} as const;

export type ShowColour = keyof typeof SHOW_COLOURS;

/** The ones that give light. */
export const SHOW_GLOWS: ReadonlySet<ShowColour> = new Set(['fire', 'ember']);

/** Plumes and tabards, in the order they are handed out along the room. */
export const SHOW_CLOTHS = [0xff6f7d, PALETTE.buildingRoofDeep, PALETTE.slideChute, PALETTE.leafMid, PALETTE.trampolinePad, PALETTE.trampolineRim] as const;

/** The raised floor. */
export const FLOOR_COLOURS = {
  light: 0xf3e3d3,
  dark: 0xc9a9c9,
  step: PALETTE.stoneGreyLight,
  edge: PALETTE.liftFrame,
  under: PALETTE.woodDark,
  carpet: 0xe0566a,
  carpetEdge: PALETTE.liftFrame,
} as const;
