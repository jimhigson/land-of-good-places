import type { CanvasTexture } from 'three';
import { iconDataUrl, type IconName } from '../../../core/icons';
import { catalogueThing, queuePictureWarm, thingIconPicture } from '../../../ui/thingIcon';

/**
 * **What a stall sells, painted on its board**: the picture of the real model
 * that the chips and the shelves show (`ui/thingIcon.ts`), so what is painted is
 * what is sold.
 *
 * Made behind a cover with the chips' own pictures. A board painted before then
 * has its words alone, and is painted again when they come.
 */
const ICON = 'icon:';
const images = new Map<string, HTMLImageElement>();

/** The picture, or null until it is made: see {@link warmBoardPictures}. */
export function boardPicture(id: string): HTMLImageElement | null {
  const image = images.get(id);
  return image?.complete && image.naturalWidth > 0 ? image : null;
}

/** Has `texture`'s pictures made behind the next cover, and the texture painted again with them. */
export function warmBoardPictures(ids: readonly string[], texture: CanvasTexture): void {
  for (const id of ids) {
    if (!id.startsWith(ICON) || typeof Image === 'undefined') continue;
    const image = images.get(id) ?? new Image();
    images.set(id, image);
    image.addEventListener('load', () => (texture.needsUpdate = true), { once: true });
    image.src = iconDataUrl(id.slice(ICON.length) as IconName, 256);
  }
  queuePictureWarm(
    ids.filter((id) => !id.startsWith(ICON)).map((id) => () => {
      const thing = catalogueThing(id);
      if (!thing) throw new Error(`boardPictures: nothing is sold called ${id}`);
      const url = thingIconPicture(thing, 'big');
      if (url === null || url === 'wait') return;
      const image = images.get(id) ?? new Image();
      images.set(id, image);
      image.addEventListener('load', () => (texture.needsUpdate = true), { once: true });
      image.src = url;
    }),
  );
}
