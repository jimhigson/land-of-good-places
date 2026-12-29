import type { Plugin } from 'vite';

interface PrecacheEntry {
  url: string;
  revision: string | null;
  size: number;
  integrity?: string;
}

export function precacheIntegrity(): {
  readonly plugin: Plugin;
  readonly transform: (entries: PrecacheEntry[]) => { manifest: PrecacheEntry[]; warnings: string[] };
};
