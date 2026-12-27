import { Group } from 'three';
import { createKeeper } from '../../art/models/keeper';
import type { StallProp } from '../../minigames/types';
import { TICKET_BOOTHS, type TicketBoothId } from './booths';
import { KeeperFace, RIGHT_ROUND } from '../KeeperFaces';
import { TICKET_BOOTH_KEEPER, TICKET_BOOTH_STAND } from './dimensions';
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
  const keeperFace = new KeeperFace({ ...keeper, turn: RIGHT_ROUND, counter: TICKET_BOOTH_STAND + 0.6 });
  let previous = 0;
  return {
    root,
    keeperFace,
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
