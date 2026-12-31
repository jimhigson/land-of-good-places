import { PALETTE } from '../style/bridge';
import { ART } from '../style/artPalette';
import type { HairStyle } from './hair';
import { KID_SKIN_TONES } from './kid';

/** Who a shopkeeper is: a child's colours and hair (`kid.ts`), and an apron. */
export interface KeeperLook {
  readonly skin: number;
  readonly hair: number;
  readonly hairStyle: HairStyle;
  readonly eyes: number;
  readonly shirt: number;
  readonly apron: number;
  readonly trousers: number;
  readonly shoe: number;
  readonly beret?: number;
}

const skin = (label: string): number => {
  const tone = KID_SKIN_TONES.find((one) => one.label === label);
  if (!tone) throw new Error(`no skin tone called ${label}`);
  return tone.colour;
};
const BLACK = PALETTE.ink;
const BROWN = PALETTE.hair;
const DARK_BROWN = 0x5b3a2a;
const GINGER = 0xd9793a;
const BLOND = 0xf0cd7a;
const GREY = 0xb9b4bd;
const NAVY = 0x46557f;
const DENIM = 0x5f82b4;
const SAND = 0xc2a27c;
const PLUM = 0x6d4f78;
/** Smart shoes, in brown and in black. */
const LACED = 0x7a4b35;
const POLISHED = 0x3b3546;
const { kidEyeBrown, kidEyeBlue, kidEyeGreen } = ART;

/** Every shopkeeper there is, each somebody else. */
export const KEEPER_LOOKS = {
  toy: { skin: skin('Umber'), hair: BLACK, hairStyle: 'short', eyes: kidEyeBrown, shirt: PALETTE.markerLemon, apron: PALETTE.markerSky, trousers: DENIM, shoe: ART.jumperRed },
  balloon: { skin: skin('Fair'), hair: GINGER, hairStyle: 'long', eyes: kidEyeGreen, shirt: PALETTE.markerSky, apron: PALETTE.markerLemon, trousers: NAVY, shoe: ART.jumperRed },
  candyFloss: { skin: skin('Sienna'), hair: BLACK, hairStyle: 'bob', eyes: kidEyeBrown, shirt: PALETTE.markerPink, apron: PALETTE.markerMint, trousers: PLUM, shoe: LACED },
  iceCream: { skin: skin('Porcelain'), hair: DARK_BROWN, hairStyle: 'bowl', eyes: kidEyeBlue, shirt: ART.cream, apron: PALETTE.markerPink, trousers: DENIM, shoe: POLISHED },
  hat: { skin: skin('Honey'), hair: DARK_BROWN, hairStyle: 'bowl', eyes: kidEyeBrown, shirt: ART.jumperRed, apron: PALETTE.markerSky, trousers: NAVY, shoe: LACED },
  stickerPet: { skin: skin('Espresso'), hair: BLACK, hairStyle: 'spiky', eyes: kidEyeBrown, shirt: PALETTE.markerMint, apron: PALETTE.markerLilac, trousers: SAND, shoe: POLISHED },
  surpriseEgg: { skin: skin('Caramel'), hair: DARK_BROWN, hairStyle: 'bob', eyes: kidEyeGreen, shirt: PALETTE.markerLemon, apron: PALETTE.blossomPink, trousers: PLUM, shoe: LACED },
  shirt: { skin: skin('Caramel'), hair: BLACK, hairStyle: 'long', eyes: kidEyeBrown, shirt: ART.cream, apron: PALETTE.flowerYellow, trousers: DENIM, shoe: ART.jumperRed },
  reception: { skin: skin('Fair'), hair: GREY, hairStyle: 'short', eyes: kidEyeBlue, shirt: ART.cream, apron: PALETTE.flowerRed, trousers: POLISHED, shoe: LACED },
  breakfast: { skin: skin('Umber'), hair: BLACK, hairStyle: 'bob', eyes: kidEyeBrown, shirt: PALETTE.flowerRed, apron: ART.cream, trousers: NAVY, shoe: LACED },
  reptile: { skin: skin('Honey'), hair: BLOND, hairStyle: 'bowl', eyes: kidEyeGreen, shirt: PALETTE.markerLemon, apron: PALETTE.leafMid, trousers: SAND, shoe: POLISHED },
  waterFight: { skin: skin('Sienna'), hair: BLACK, hairStyle: 'short', eyes: kidEyeBrown, shirt: ART.cream, apron: PALETTE.markerSky, trousers: DENIM, shoe: LACED },
  dodgems: { skin: skin('Porcelain'), hair: BLOND, hairStyle: 'long', eyes: kidEyeBlue, shirt: ART.cream, apron: PALETTE.markerPink, trousers: NAVY, shoe: POLISHED },
  hotAirBalloon: { skin: skin('Umber'), hair: DARK_BROWN, hairStyle: 'bob', eyes: kidEyeBrown, shirt: PALETTE.markerPink, apron: PALETTE.markerLilac, trousers: SAND, shoe: LACED },
  spaceFerrisWheel: { skin: skin('Caramel'), hair: BROWN, hairStyle: 'short', eyes: kidEyeBrown, shirt: PALETTE.markerLilac, apron: PALETTE.markerSky, trousers: NAVY, shoe: POLISHED },
  painter: { skin: skin('Honey'), hair: BLACK, hairStyle: 'bob', eyes: kidEyeBrown, shirt: ART.cream, apron: PALETTE.markerMint, trousers: DENIM, shoe: LACED, beret: ART.jumperRed },
  chips: { skin: skin('Fair'), hair: GINGER, hairStyle: 'short', eyes: kidEyeBlue, shirt: ART.cream, apron: PALETTE.markerSky, trousers: NAVY, shoe: ART.jumperRed },
  penguinZoo: { skin: skin('Umber'), hair: BLACK, hairStyle: 'short', eyes: kidEyeBrown, shirt: PALETTE.markerSky, apron: PALETTE.markerSky, trousers: NAVY, shoe: LACED },
  penguinStall: { skin: skin('Porcelain'), hair: GINGER, hairStyle: 'bob', eyes: kidEyeGreen, shirt: ART.cream, apron: PALETTE.markerPink, trousers: DENIM, shoe: POLISHED },
} as const satisfies Record<string, KeeperLook>;

export type KeeperName = keyof typeof KEEPER_LOOKS;
