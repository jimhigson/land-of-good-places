import type { Story } from '../story';
import { AT, LINES } from './script';
import { stageHide } from './stage';

export const HIDE: Story = {
  name: 'hide',
  leave: 'Leave the story',
  beats: [0, AT.book, AT.cushion, AT.pie, AT.lost, AT.asleep],
  end: AT.end,
  lines: LINES,
  afoot: true,
  stage: stageHide,
};
