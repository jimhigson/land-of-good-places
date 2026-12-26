import { Vector3 } from 'three';
import { chunkPart } from '../lazyChunks';
import { MAG_FROM, MAG_TO, STAR_BYTES } from './starPack';
import type * as StarDataModule from './starData';

/**
 * **The stars** — the one list, for the park's sky and the planetarium's dome
 * alike, so what is learned inside is there outside. Fetched after the game
 * starts: a sky with none in it yet is a sky at dusk.
 */
export const STAR_DATA = chunkPart<typeof StarDataModule>('the stars', 'src/world/stars/starData.ts', () => import('./starData'));

export class StarCatalogue {
  readonly count: number;
  /** As packed, for the graphics card (`starPack.ts`). */
  readonly bytes: Uint8Array;
  private readonly view: DataView;

  constructor(base64: string) {
    this.bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    this.count = this.bytes.length / STAR_BYTES;
    this.view = new DataView(this.bytes.buffer);
  }

  /** Where star `i` is on the sky (`starTime.ts`'s `equatorial`). */
  place(i: number, into = new Vector3()): Vector3 {
    const at = i * STAR_BYTES;
    return into.set(this.view.getInt16(at, true), this.view.getInt16(at + 2, true), this.view.getInt16(at + 4, true)).normalize();
  }

  magnitude(i: number): number {
    return MAG_FROM + ((this.bytes[i * STAR_BYTES + 6] as number) / 255) * (MAG_TO - MAG_FROM);
  }
}

let made: StarCatalogue | null = null;

/** The catalogue if it is here, else `null`. */
export function starCatalogue(): StarCatalogue | null {
  const data = STAR_DATA.loaded;
  if (!made && data) made = new StarCatalogue(data.STARS);
  return made;
}
