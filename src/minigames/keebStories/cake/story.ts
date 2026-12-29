import type { Story } from '../story';
import { AT, LINES } from './script';
import { stageCake } from './stage';

export const CAKE: Story = {
  name: 'cake',
  leave: 'Leave the story',
  beats: [0, AT.moustache, AT.lamp, AT.plant, AT.gone, AT.saved],
  end: AT.end,
  lines: LINES,
  afoot: true,
  stage: stageCake,
};
