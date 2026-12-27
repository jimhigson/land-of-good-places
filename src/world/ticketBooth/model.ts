import type * as TicketBoothModule from '../../art/models/ticketBooth';
import { chunkPart } from '../lazyChunks';

/** The ticket booth's model: a chunk of its own, fetched with the game (`main.ts`'s `loadGame`), as the ferris wheel's kiosk is. */
export const TICKET_BOOTH_MODEL = chunkPart<typeof TicketBoothModule>(
  'the ticket booths',
  'src/art/models/ticketBooth.ts',
  () => import('../../art/models/ticketBooth'),
);

export function ticketBoothModel(): typeof TicketBoothModule {
  const model = TICKET_BOOTH_MODEL.loaded;
  if (!model) throw new Error("the ticket booths' model has not loaded: main.ts's loadGame() fetches it, and scripts/lib/eagerInteriors.mts provides it on Node");
  return model;
}
