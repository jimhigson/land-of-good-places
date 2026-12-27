import { PALETTE } from '../../core/palette';

/** The ticket booth's parts and their colours, in its ride's own colour. One entry per node in `ticketBooth.glb`. */
export function ticketBoothColours(ride: number): Readonly<Record<string, number>> {
  return {
    ticket_booth_plinth: PALETTE.wood,
    ticket_booth_walls: PALETTE.buildingWall,
    ticket_booth_ledge: PALETTE.woodLight,
    ticket_booth_panel: ride,
    ticket_booth_roof: PALETTE.buildingWall,
    ticket_booth_awning: ride,
    ticket_booth_awning_cream: PALETTE.buildingWall,
    ticket_booth_sign: ride,
    ticket_booth_sign_posts: PALETTE.wood,
  };
}
