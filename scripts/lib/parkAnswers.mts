/**
 * **The saved answers of a park file, worked out afresh** (`src/world/prebuilt/answers.ts`).
 *
 * The rules live in the game's own code, handed to `savedAnswer`; this only
 * runs them, in a fresh process with every answer computed rather than read
 * (`scripts/park-answers.mts`). `save:park-answers` writes what they say into
 * the checked-in file, and `validatePark` fails a file that says anything else.
 */
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';

import type { ParkFile } from '../../src/world/prebuilt/parkFile.ts';
import type { Json } from '../../src/world/prebuilt/plainData.ts';
import { checkedInParkText, parkFilePath, parkFileSha, readParksManifest, writeParksManifest, writeWhole } from './checked-in-parks.mjs';

export type ParkAnswers = Readonly<Record<string, Json>>;
/** What `scripts/park-answers.mts` prints its answers behind. */
export const ANSWERS_LINE = 'park-answers: ';

const run = promisify(execFile);

/** Every saved answer, computed by this source for the park in `file`. */
export async function freshParkAnswers(root: string, seed: number, file: string): Promise<ParkAnswers> {
  const { LGP_PARK_RESTART: _restart, LGP_PARK_FILE_UNSOLVED: _unsolved, ...rest } = process.env;
  const { stdout } = await run(
    process.execPath,
    ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', 'scripts/park-answers.mts'],
    { cwd: root, env: { ...rest, LGP_SEED: String(seed), LGP_PARK_FILE: file }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const line = stdout.split('\n').find((l) => l.startsWith(ANSWERS_LINE));
  if (!line) throw new Error(`park answers: seed ${seed} gave none:\n${stdout.slice(-2000)}`);
  return JSON.parse(line.slice(ANSWERS_LINE.length)) as ParkAnswers;
}

/** The answers in which `saved` and `fresh` are not the same, missing and left-over ones included. */
export function answersApart(saved: ParkAnswers | undefined, fresh: ParkAnswers): string[] {
  const keys = new Set([...Object.keys(saved ?? {}), ...Object.keys(fresh)]);
  return [...keys].filter((key) => JSON.stringify(saved?.[key]) !== JSON.stringify(fresh[key])).sort();
}

/** Writes this source's answers into a checked-in park, and its manifest line's sha with them. No solve; says which changed. */
export async function saveParkAnswers(root: string, seed: number): Promise<string[]> {
  const path = parkFilePath(root, seed);
  const park = JSON.parse(readFileSync(path, 'utf8')) as ParkFile;
  const answers = await freshParkAnswers(root, seed, path);
  const apart = answersApart(park.answers, answers);
  if (apart.length === 0) return apart;
  const manifest = readParksManifest(root);
  const line = manifest?.seeds[String(seed)];
  if (!manifest || !line) throw new Error(`park answers: parks/manifest.json has no line for seed ${seed}`);
  const text = checkedInParkText({ ...park, answers });
  writeWhole(path, text);
  writeParksManifest(root, { ...manifest, seeds: { ...manifest.seeds, [String(seed)]: { ...line, file: parkFileSha(text) } } });
  return apart;
}
