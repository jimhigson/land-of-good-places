import { saveFlags } from '../../state/flags';
import { discoverSecret, KEEB_STORIES_SECRET } from '../../state/secrets';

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

/**
 * Never the one that began last, whether she saw it out or left (Jim, 29 Dec 2026: *"the user gets the
 * next one next time even if they skipped it"*). The first that has never begun for her; after
 * that, one she has yet to see to its end, so that the secret stays in reach; and then the one
 * that began longest ago. Both lists: the latest last.
 */
export function nextStory({ keebStories: seen, keebStoriesBegun: begun }: Pick<typeof saveFlags, 'keebStories' | 'keebStoriesBegun'> = saveFlags): StoryName {
  const known = begun.filter(isStoryName);
  const others = known.slice(0, -1);
  return STORY_NAMES.find((name) => !known.includes(name)) ?? others.find((name) => !seen.includes(name)) ?? others[0]!;
}

/** What he says at his door when it is the next: he asks her in for that. */
export const INVITES: Readonly<Record<StoryName, readonly string[]>> = {
  dinner: ['Come in for dinner!', 'Dinner is ready!', 'I made lots of food!'],
  tidy: ['Come in and help me!', 'My room is a mess!'],
  cake: ['I made a big cake!', 'Can you guard my cake?'],
  hide: ['Come in and play!', 'I am good at hiding!'],
  hiccups: ['Come in for fizzy juice!', 'I made fizzy juice!'],
};

/** The curtain is open on it: the next time she comes there is another. */
export function beganStory(name: StoryName): void {
  saveFlags.markKeebStoryBegun(name);
}

/** She has watched it to its end: it goes in her save, and the last of them all gives her the secret. */
export function sawStory(name: StoryName): void {
  saveFlags.markKeebStorySeen(name);
  if (STORY_NAMES.every((one) => saveFlags.keebStories.includes(one))) discoverSecret(KEEB_STORIES_SECRET);
}

/** The one behind the curtain. A developer's link shows one and leaves no trace of it. */
export interface Showing {
  readonly name: StoryName;
  readonly counts: boolean;
}

let asked: Showing | null = null;

/** The next time she goes in is a link's doing: `/keeb-story?story=tidy`, or with no name whichever is next. */
export function askForStory(name: StoryName | null): void {
  asked = { name: name ?? nextStory(), counts: false };
}

export function takeStory(): Showing {
  const showing = asked ?? { name: nextStory(), counts: true };
  asked = null;
  return showing;
}
