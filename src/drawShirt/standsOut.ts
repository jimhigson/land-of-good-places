import { drawingColours } from '../art/models/drawnShirt';

/** What she may begin with, the merriest first. Of the last two, one is far from any cloth. */
const BEGIN = ['Blue', 'Red', 'Yellow', 'White', 'Plum'];
/** How far apart in brightness two colours are to be told apart at a glance, as WCAG measures it: 1 is not at all, 21 is black on white. */
export const STANDS_OUT = 3;

const brightness = (colour: number): number =>
  [16, 8, 0].reduce((sum, shift, i) => {
    const c = ((colour >> shift) & 0xff) / 255;
    return sum + (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]!;
  }, 0);

export function apart(one: number, other: number): number {
  const [a, b] = [brightness(one), brightness(other)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The colour her brush begins with on a shirt of this colour, as a drawing's number: one that shows. */
export function standsOutOn(cloth: number): number {
  const colours = drawingColours();
  const begin = BEGIN.map((label) => colours.findIndex((one) => one.label === label));
  const from = (i: number): number => apart(colours[i]!.colour, cloth);
  return (begin.find((i) => from(i) >= STANDS_OUT) ?? begin.reduce((best, i) => (from(i) > from(best) ? i : best))) + 1;
}
