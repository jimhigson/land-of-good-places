/**
 * **Does she take the lift rather than the stairs?** The one place the ride
 * lifts ask whether somebody is in a wheelchair.
 *
 * The answer belongs to the wheelchair work (`feat/wheelchair`, Jim, 19 Dec
 * 2026: *"some NPCs should be wheelchair users, and also in the character
 * select screen, can choose a wheelchair"*), whose handoff names
 * `Player.usesWheelchair` as *"the one question the lift work reads"*. Until
 * that lands this reads the field if it is there and says no if it is not, so
 * nothing changes for anybody today, and the day it lands this is the only
 * line to look at again.
 */
export function takesTheLift(who: object): boolean {
  return (who as { readonly usesWheelchair?: unknown }).usesWheelchair === true;
}
