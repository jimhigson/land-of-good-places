import type { Story } from '../story';
import { AT, LINES, MENUS } from './script';
import { stageDinner } from './stage';

/** Another menu each time. */
let visits = 0;

/**
 * **Dinner at Keeb-Kerb's** (Jim, 26 Dec 2026: *"this house scene should be a
 * non-interactive scripted event that happens inside the house"*). He lays on a
 * feast, has one little taste, and breathes in the lot, tablecloth and all. Then
 * he finds the biscuit he had hidden, and they share it.
 */
export const DINNER: Story = {
  name: 'dinner',
  leave: 'Leave dinner',
  beats: [0, AT.eyeing, AT.breathe, AT.burp, AT.plate, AT.hidden],
  end: AT.end,
  lines: LINES,
  afoot: false,
  stage: (cast) => stageDinner({ ...cast, menu: MENUS[visits++ % MENUS.length]! }),
};
