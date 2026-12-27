import { Group } from 'three';
import { createKeeper } from '../../art/models/keeper';
import type { StallProp } from '../../minigames/types';
import { TICKET_BOOTHS, type TicketBoothId } from './booths';
import { TICKET_BOOTH_KEEPER } from './dimensions';
import { ticketBoothModel } from './model';

/** A ride's ticket booth with its keeper at the window, solid as it is drawn: she cannot get in, or be shut in. */
export function createTicketBoothProp(id: TicketBoothId): StallProp {
  const look = TICKET_BOOTHS[id];
  const root = new Group();
  root.name = `stall:${id}`;
  const booth = ticketBoothModel().createTicketBooth(look);
  const keeper = createKeeper({ colour: look.keeper });
  keeper.root.position.set(0, TICKET_BOOTH_KEEPER, -0.08);
  root.add(booth.root, keeper.root);
  let previous = 0;
  return {
    root,
    height: booth.height,
    addSolids: (physics) => physics.ownedBy('booth', () => booth.solids.map((part) => physics.solid(part, 'hull', 'ticket booth'))),
    update(elapsed: number): void {
      keeper.update?.(Math.max(0, elapsed - previous), elapsed);
      previous = elapsed;
    },
    dispose(): void {
      booth.dispose();
      keeper.dispose?.();
    },
  };
}
