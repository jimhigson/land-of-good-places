import type { CruiserService } from '../coaster/cruiserService';

/**
 * **The big rides, as the crowd sees them** (#1073): the Skyride's own service
 * (`coaster/cruiserService.ts`), one for each ride that is built. A child
 * walks herself to the foot of a ride's stairs, or its lift, holding a ticket;
 * from there `riders.ts` has her until she is back down.
 */
export const THRILL_RIDES = ['fastCoaster', 'logFlume'] as const;
export type ThrillRideName = (typeof THRILL_RIDES)[number];

const services = new Map<ThrillRideName, CruiserService>();

export function thrillRideService(name: ThrillRideName): CruiserService | null {
  return services.get(name) ?? null;
}

export function setThrillRideService(name: ThrillRideName, service: CruiserService | null): void {
  if (service) services.set(name, service);
  else services.delete(name);
}

/** Structural, so a ride can read it off any driver: this child's ticket for that ride, once she is at its foot. */
export interface ThrillPassenger {
  thrillTicket(ride: ThrillRideName): number | null;
}

/** Structural, too: a child the ride may seat at once, beside the player. False if she is busy. */
export interface ThrillBoarder {
  boardThrill(ride: ThrillRideName, ticket: number): boolean;
}
