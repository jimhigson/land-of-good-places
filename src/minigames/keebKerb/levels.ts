import { KEEB_KERB_LEVELS, type KeebKerbLevelId } from './api';

/**
 * **The levels of The Adventures of Keeb-Kerb, drawn as text.**
 *
 * Every level is a list of *screens*, each 16 tiles wide, laid side by side.
 * One character is one tile, one metre square. Writing them as pictures means
 * a level can be read — and changed — by looking at it, and a screen at a time
 * keeps the columns honest.
 *
 * | char | what                                                          |
 * |------|---------------------------------------------------------------|
 * | `#`  | ground: solid                                                  |
 * | `=`  | a platform you can jump up through and stand on                |
 * | `*`  | a star block: solid, until a spat star breaks it              |
 * | `S`  | where Keeb-Kerb starts (also the first checkpoint)            |
 * | `c`  | a checkpoint flag                                             |
 * | `G`  | the goal                                                      |
 * | `o`  | a berry to collect, just for fun                              |
 * | `e`  | a gentle walker, standing on whatever is below it            |
 * | `F`  | a gentle flyer, bobbing where it is drawn                     |
 * | `u` `z` `k` | Bubbo, Zippit, Boinker: walkers carrying Bubble, Spark, Boing |
 * | `l`  | Leafling: a flyer carrying Leaf (see `abilities.ts`)          |
 * | `t` `b` `f` | a tree, a bush, a flower: scenery, not solid          |
 *
 * The rules that keep every level winnable by a six-year-old, held by
 * `check:keeb-kerb` rather than by promise:
 *
 * - **Nothing reaches the top row.** Floating is unlimited, so there is always
 *   a way over anything.
 * - **Falling costs nothing.** A pit bubbles her back to the last flag she
 *   touched, and flags are never far apart.
 * - **Nothing is in the way that needs a trick.** Inhaling and spitting stars
 *   is how you pop enemies and break star blocks for berries — it is never the
 *   only way on.
 */

/** Tiles in every screen, across. */
export const SCREEN_WIDTH = 16;

/** How each level is painted. Plain hex, read by `view.ts`. */
export interface LevelTheme {
  /** Sky gradient, top and bottom of the screen. */
  readonly skyTop: number;
  readonly skyBottom: number;
  /** The top surface of ground tiles. */
  readonly groundTop: number;
  /** The fill beneath it. */
  readonly groundFill: number;
  readonly platform: number;
  /** Far-away hills (or clouds, or candy mountains) behind everything. */
  readonly hills: number;
  readonly hillsFar: number;
  /** Scenery colours: tree/bush/flower bodies and their accents. */
  readonly leaf: number;
  readonly trunk: number;
  readonly flower: number;
  readonly flowerCentre: number;
  /**
   * The plain creatures' body colour. Never a power's colour (`abilities.ts`:
   * aqua, yellow, green, violet), so a creature that carries a power stands
   * out from the crowd by colour as well as by what it wears.
   */
  readonly enemy: number;
  readonly enemyAccent: number;
  /** True for the night level: stars in the sky, glowing berries. */
  readonly night?: boolean;
  /** Platforms drawn as puffy clouds rather than planks. */
  readonly puffyPlatforms?: boolean;
}

export interface LevelDefinition {
  readonly id: KeebKerbLevelId;
  /** Shown on the level card: "Level 1 — Mellow Meadow". */
  readonly name: string;
  readonly theme: LevelTheme;
  /** Screens, each `rows` strings of exactly {@link SCREEN_WIDTH} characters. */
  readonly screens: readonly (readonly string[])[];
}

// ------------------------------------------------------------------ meadow

const MEADOW: LevelDefinition = {
  id: 'meadow',
  name: 'Mellow Meadow',
  theme: {
    skyTop: 0x8fd0ff,
    skyBottom: 0xe8f7ff,
    groundTop: 0x7ccf6a,
    groundFill: 0xc98b5a,
    platform: 0xd9a066,
    hills: 0xa6e08e,
    hillsFar: 0xc9ecb9,
    leaf: 0x5cbf5a,
    trunk: 0x9a6a45,
    flower: 0xffffff,
    flowerCentre: 0xffd84d,
    enemy: 0xf2a65a,
    enemyAccent: 0x6cc35a,
  },
  screens: [
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '         o o o  ',
      '                ',
      '  t      ===    ',
      '    S   f  u f  ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '          o     ',
      '  l      ###    ',
      '   f e  ####z b ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '      o  o      ',
      '                ',
      '                ',
      '  b    c     k  ',
      '#####  #########',
      '#####  #########',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '        ooo     ',
      '       *****    ',
      '                ',
      '                ',
      '  t      e    f ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '          F     ',
      '                ',
      '      o   o     ',
      '                ',
      '  c             ',
      '     ===  ===   ',
      '####          ##',
      '####          ##',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '      o o o     ',
      '                ',
      '  e    f    G   ',
      '################',
      '################',
    ],
  ],
};

// ------------------------------------------------------------------ clouds

const CLOUDS: LevelDefinition = {
  id: 'clouds',
  name: 'Cuddle Clouds',
  theme: {
    skyTop: 0x7fb8ff,
    skyBottom: 0xffe3f6,
    groundTop: 0xffffff,
    groundFill: 0xe3ecff,
    platform: 0xffffff,
    hills: 0xf4f0ff,
    hillsFar: 0xdfe9ff,
    leaf: 0xc9b8ff,
    trunk: 0xb0a0e8,
    flower: 0xfff3a6,
    flowerCentre: 0xff9ec7,
    enemy: 0xffc49a,
    enemyAccent: 0xfff1e0,
    puffyPlatforms: true,
  },
  screens: [
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '         o o    ',
      '             l  ',
      ' f S     ===    ',
      '#######         ',
      '#######         ',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '       o        ',
      '                ',
      '      ===   F   ',
      '     o o o      ',
      ' ===       ===  ',
      '                ',
      '                ',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '   o o o        ',
      '                ',
      '  c  b  u       ',
      '#########  ===  ',
      '#########       ',
      '                ',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '       F        ',
      '                ',
      '  ===      o    ',
      '         ===    ',
      '                ',
      '===          ===',
      '                ',
      '                ',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '     o  o  o    ',
      '                ',
      '    F      F    ',
      '                ',
      '        c l     ',
      ' ===   ===   ===',
      '                ',
      '                ',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '     o o o      ',
      '    *******     ',
      '                ',
      ' c   e  f  G    ',
      '################',
      '################',
    ],
  ],
};

// ------------------------------------------------------------------ candy

const CANDY: LevelDefinition = {
  id: 'candy',
  name: 'Sprinkle Hills',
  theme: {
    skyTop: 0xffc2e2,
    skyBottom: 0xfff4d9,
    groundTop: 0xff9ec7,
    groundFill: 0x9b5e3c,
    platform: 0x8fdcff,
    hills: 0xffd1e6,
    hillsFar: 0xffe6f0,
    leaf: 0xff7fb6,
    trunk: 0xffffff,
    flower: 0xffe066,
    flowerCentre: 0xff7fb6,
    enemy: 0xffa25c,
    enemyAccent: 0xfff0a8,
  },
  screens: [
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '        o o     ',
      '       ####     ',
      '  S tk ####  e  ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '          o     ',
      '          o     ',
      '         ###    ',
      '       ######   ',
      '   e  ########  ',
      ' f   #########  ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '       F        ',
      '    o     o     ',
      '                ',
      '  c    ===    t ',
      '####         ###',
      '####         ###',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '        ooo     ',
      '        ***     ',
      '        ***     ',
      '                ',
      '                ',
      '   z   f     e  ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '      *****     ',
      '      *ooo*     ',
      ' ck   *****   e ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '     o o o      ',
      '                ',
      ' t  c   f   G   ',
      '################',
      '################',
    ],
  ],
};

// ------------------------------------------------------------------ night

const NIGHT: LevelDefinition = {
  id: 'night',
  name: 'Twinkle Night',
  theme: {
    skyTop: 0x1d1f4e,
    skyBottom: 0x5a4a9e,
    groundTop: 0x6f86e8,
    groundFill: 0x2e2a5c,
    platform: 0xa995ff,
    hills: 0x3a3a7a,
    hillsFar: 0x2a2c66,
    leaf: 0x4fd1c5,
    trunk: 0x6b5bb0,
    flower: 0xfff3a6,
    flowerCentre: 0xffffff,
    enemy: 0xff9ad5,
    enemyAccent: 0xffe0f0,
    night: true,
  },
  screens: [
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '        o o o   ',
      '                ',
      ' t S  f  ===  u ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '        F       ',
      '                ',
      '    o      o    ',
      '        l       ',
      '   ===    ===   ',
      '                ',
      '###          ###',
      '###          ###',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '         o      ',
      '        ###     ',
      '      #####     ',
      '  c  ######  k  ',
      '    #######     ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '         F      ',
      '                ',
      '                ',
      '  o  o  o  o    ',
      '                ',
      '  ===  ===  === ',
      '                ',
      '#              #',
      '#              #',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '      ooooo     ',
      '     *******    ',
      '                ',
      '                ',
      '  z  c  e    f  ',
      '################',
      '################',
    ],
    [
      '                ',
      '                ',
      '                ',
      '                ',
      '                ',
      '        ooo     ',
      '        ***     ',
      '                ',
      '                ',
      ' c   e   f  G   ',
      '################',
      '################',
    ],
  ],
};

/**
 * Every level, keyed by id. A `Record` over {@link KeebKerbLevelId}, so the
 * list of ids in `api.ts` and this table cannot disagree: a level named there
 * with no map here does not compile.
 */
const LEVEL_TABLE: Readonly<Record<KeebKerbLevelId, LevelDefinition>> = {
  meadow: MEADOW,
  clouds: CLOUDS,
  candy: CANDY,
  night: NIGHT,
};

/** The levels in play order — `KEEB_KERB_LEVELS`'s order, which owns it. */
export const LEVELS: readonly LevelDefinition[] = KEEB_KERB_LEVELS.map((id) => LEVEL_TABLE[id]);
