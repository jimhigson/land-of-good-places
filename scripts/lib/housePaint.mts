import { colourKey, HOUSE_COLOURS, type HouseColour } from '../../src/minigames/keebStories/colours.ts';

/**
 * What goes in front of `keeb_dinner.sculta` and `keeb_stories.sculta`: each
 * colour of Keeb-Kerb's house as `paint_<word>`, for a thing that is one shape
 * in several. In the file it is only a key (`colourKey`): the colour itself
 * stays in `keebStories/colours.ts`. For a picture, the colour itself.
 */
export function housePaint(forPicture: boolean): string {
  return (Object.keys(HOUSE_COLOURS) as HouseColour[]).map((word) => {
    const value = HOUSE_COLOURS[word];
    const rgb = forPicture ? [16, 8, 0].map((shift) => (((value >> shift) & 0xff) / 255).toFixed(4)) : [colourKey(word), 0, 0];
    return `paint_${word} = (${rgb.join(', ')})`;
  }).join('\n');
}
