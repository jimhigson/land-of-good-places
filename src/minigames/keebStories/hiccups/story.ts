import { KEEB_HOUSE_MODEL } from '../../../world/keebHouse/model';
import type { Story } from '../story';
import { AT, LINES } from './script';
import { stageHiccups } from './stage';

export const HICCUPS: Story = {
  name: 'hiccups',
  leave: 'Leave the story',
  beats: [0, AT.table, AT.outside, AT.stop, AT.boo, AT.quiet],
  end: AT.end,
  lines: LINES,
  afoot: true,
  fetch: () => KEEB_HOUSE_MODEL.load(),
  stage: stageHiccups,
};
