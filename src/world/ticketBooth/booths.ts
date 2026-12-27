import type { IconName } from '../../core/icons';
import { PALETTE } from '../../core/palette';

/** What a ride's ticket booth and its name board show. */
export interface TicketBoothLook {
  readonly name: string;
  /** Left out where the ride itself is the picture, and the name is long. */
  readonly icon?: IconName;
  /** The awning's stripes, the panel under the window and the board's rim. */
  readonly colour: number;
  /** The keeper's jumper. */
  readonly keeper: number;
}

/**
 * **The rides with a ticket booth or a name board.** Only a ride on the ground
 * with no door of its own has one (Jim, 26 Dec 2026): a ride with a station to
 * walk up to does not. A new booth is one line here, and its ride in
 * `spots.ts`'s `BOOTH_RIDES` if the generator is to place it.
 */
export const TICKET_BOOTHS = {
  dodgems: { name: 'Dodgems', icon: 'car', colour: PALETTE.markerPink, keeper: PALETTE.markerMint },
  waterFight: { name: 'Water Fight', icon: 'drop', colour: PALETTE.markerSky, keeper: PALETTE.markerLemon },
  hotAirBalloon: { name: 'Hot Air Balloon', icon: 'balloon', colour: PALETTE.markerLilac, keeper: PALETTE.markerPink },
  /** Its own kiosk, built into the wheel, wears the board. */
  spaceFerrisWheel: { name: 'Space Ferris Wheel', colour: PALETTE.markerLilac, keeper: PALETTE.markerSky },
} as const satisfies Record<string, TicketBoothLook>;

export type TicketBoothId = keyof typeof TICKET_BOOTHS;
