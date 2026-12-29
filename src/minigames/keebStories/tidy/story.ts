import type { Story } from '../story';
import { AT, LINES } from './script';
import { stageTidy } from './stage';

export const TIDY: Story = {
  name: 'tidy',
  leave: 'Leave the story',
  beats: [0, AT.faster, AT.tidy, AT.tickle, AT.choo, AT.sock],
  end: AT.end,
  lines: LINES,
  afoot: true,
  stage: stageTidy,
};
