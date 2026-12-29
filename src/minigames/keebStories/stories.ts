import { CAKE } from './cake/story';
import { DINNER } from './dinner/story';
import { HICCUPS } from './hiccups/story';
import { HIDE } from './hide/story';
import type { StoryName } from './names';
import type { Story } from './story';
import { TIDY } from './tidy/story';

/** All of Keeb-Kerb's stories. Their order is `names.ts`'s. */
export const STORIES: Readonly<Record<StoryName, Story>> = { dinner: DINNER, tidy: TIDY, cake: CAKE, hide: HIDE, hiccups: HICCUPS };
