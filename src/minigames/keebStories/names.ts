import { saveFlags } from '../../state/flags';

/**
 * **Which story Keeb-Kerb has for her next.** In the order a new child sees
 * them; each once before any comes round again. Its own small file, because
 * his house in the park asks it (`stalls.ts`) and the stories themselves are
 * fetched behind the curtain.
 */
export const STORY_NAMES = ['dinner', 'tidy', 'cake', 'hide', 'hiccups'] as const;
export type StoryName = (typeof STORY_NAMES)[number];

export function isStoryName(name: string | null): name is StoryName {
  return (STORY_NAMES as readonly (string | null)[]).includes(name);
}

/** The first she has not seen; when she has seen them all, the one she saw longest ago. `seen`: the latest last. */
export function nextStory(seen: readonly string[]): StoryName {
  return STORY_NAMES.find((name) => !seen.includes(name)) ?? seen.filter(isStoryName)[0] ?? STORY_NAMES[0];
}

/** What he says at his door when it is the next: he asks her in for that. */
export const INVITES: Readonly<Record<StoryName, readonly string[]>> = {
  dinner: ['Come in for dinner!', 'Dinner is ready!', 'I made lots of food!'],
  tidy: ['Come in and help me!', 'My room is a mess!'],
  cake: ['I made a big cake!', 'Can you guard my cake?'],
  hide: ['Come in and play!', 'I am good at hiding!'],
  hiccups: ['Come in for fizzy juice!', 'I made fizzy juice!'],
};

let asked: StoryName | null = null;

/** The next time she goes in, this one: `/keeb-story?story=tidy`. */
export function askForStory(name: StoryName): void {
  asked = name;
}

export function takeStory(): StoryName {
  const name = asked ?? nextStory(saveFlags.keebStories);
  asked = null;
  return name;
}
