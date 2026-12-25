import type { InteractClaim } from '../InteractRouter';
import type { Selection } from '../Selection';

/** What the press rule asks of a ride lift's panel (`ui/LiftPanel.ts`). */
interface PressablePanel {
  /** The panel is up and has a button to press. */
  readonly awaitingPress: boolean;
  pressFocused(): void;
}

/**
 * **A ride lift's panel takes E only while no chip says E does something else.**
 *
 * A ride's lift opens on the very platform she waits on, so its panel is up at
 * the same time as "Ride Skyride (E)" — and the panel used to take the press:
 * the chip said ride, the lift came (found 25 Dec 2026 at the top of the
 * Skyride's stairs). The chip is what she reads, so the chip wins. With no
 * chip, or with the lift's own "Call the lift", the panel is pressed as before;
 * and once the lift has her, its floors are all there is to press.
 */
export function liftPressClaim(
  name: string,
  panel: PressablePanel,
  /** Is this zone one of the lift's own? */
  ownsZone: (id: string) => boolean,
  selection: Pick<Selection, 'selected' | 'actions'>,
  riding: () => boolean,
): InteractClaim {
  const chipSaysOtherwise = (): boolean => {
    const zone = selection.selected;
    return zone !== null && selection.actions.length > 0 && !ownsZone(zone.id);
  };
  return {
    name,
    active: () => panel.awaitingPress && (riding() || !chipSaysOtherwise()),
    run: () => panel.pressFocused(),
  };
}
