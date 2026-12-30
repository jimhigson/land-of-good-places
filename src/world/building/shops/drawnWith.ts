import type { AssetHandle } from '../../../art/style/asset';
import type { LazyPart } from '../../LazyPart';
import type { ShopItem } from './catalogue';

/**
 * A thing in the catalogue whose model comes late: `make` is handed what it is
 * drawn with, and there is no model (`null`) until that is here.
 */
export function drawnWith<T>(body: LazyPart<T>, make: (here: T) => AssetHandle): Pick<ShopItem, 'model'> & { readonly body: LazyPart<T> } {
  return { body, model: () => (body.loaded === null ? null : make(body.loaded)) };
}
