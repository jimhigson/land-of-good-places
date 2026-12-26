import { chunkPart } from '../lazyChunks';
import type * as WeatherShowModule from './show';

/** The rain and the umbrellas are a chunk of their own, fetched alongside the game rather than in the boot set (`main.ts`'s `loadGame`). */
export const WEATHER_PART = chunkPart<typeof WeatherShowModule>('the weather', 'src/world/weather/show.ts', () => import('./show'));
