import type { InputScreen } from '../../core/input/Screens';
import type { Selection } from '../../world/Selection';
import type { OpenStallView } from '../../world/StallView';

/**
 * **A stall a child is looking into, as her controls find it**
 * (`world/StallView.ts`): a stall is things in the world, not buttons, so a
 * direction chooses the next one that way, as a tap on it does, and the use
 * button its chip. Back closes it.
 *
 * One for each child: player one's is added to the page's `screens`, a
 * second child's to her own (`ownScreens.ts`). `stall` answers with the one
 * *she* is looking into and `selection` with her own.
 */
export function stallScreen(root: HTMLElement, stall: () => OpenStallView | null, selection: () => Selection | null): InputScreen {
  return {
    name: 'stall',
    root,
    isOpen: () => stall() !== null,
    back: () => stall()?.close(),
    move: (dx, dy) => {
      if (!stall()?.hurry()) selection()?.step(dx, dy);
    },
    press: () => {
      if (stall()?.hurry()) return;
      const hers = selection();
      if (hers?.selected) hers.handleInteractPress();
      else hers?.step(0, 0);
    },
    second: () => {
      const open = stall();
      if (!open || open.hurry()) return;
      const zone = open.zoneOfPadX();
      if (zone) selection()?.use(zone);
      else selection()?.handleOtherChipPress(1);
    },
    keys: () => stall()?.claimedKeys ?? null,
    key: (code) => {
      const zone = stall()?.zoneOfKey(code);
      if (zone) selection()?.use(zone);
    },
  };
}
