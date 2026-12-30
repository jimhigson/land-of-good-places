import type { Plugin } from 'vite';

/** One of the game's files, as the worker has it in its list. The page itself is there whole. */
export interface PrecacheFile {
  readonly url: string;
  readonly revision: string | null;
  /** None on the icons and the manifest: the plugin adds those after. */
  readonly integrity?: string;
  readonly page?: string;
}

interface PrecacheEntry {
  url: string;
  revision: string | null;
  size: number;
  integrity?: string;
  page?: string;
}

export function precacheIntegrity(): {
  readonly plugin: Plugin;
  readonly transform: (entries: PrecacheEntry[]) => { manifest: PrecacheEntry[]; warnings: string[] };
};
