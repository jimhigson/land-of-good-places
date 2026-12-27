/**
 * **The first half of `pnpm run build`**: works out, from this very source, what
 * the game would otherwise work out every time it opens (Jim, 27 Dec 2026:
 * *"prioritise the rebuild to have this saved at build time, not at boot
 * time"*), and puts it in the files the build ships:
 *
 * - `save:park-answers` — what the park is asked once it stands (`parks/`);
 * - `save:far-shapes` — every model's far-away shapes (`src/art/farShapes.json`).
 *
 * Both files are checked in too, for the dev server and for a diff that says what
 * moved: commit what a build changes in them. A build of source already saved for
 * does nothing here (`.cache/`).
 *
 * **A build that cannot do it fails.** Most saved answers cannot tell that they
 * are out of date, and one that is would ship a park this source does not build.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SAVED = join('.cache', 'lgp-start-saved');
const WATCHED = ['src', 'parks', 'scripts', 'pnpm-lock.yaml'];

function sourceHash(): string {
  const hash = createHash('sha256');
  const add = (path: string): void => {
    hash.update(path);
    hash.update(readFileSync(path));
  };
  for (const at of WATCHED) {
    if (at.includes('.')) add(at);
    else for (const entry of readdirSync(at, { recursive: true, withFileTypes: true }).filter((each) => each.isFile()).map((each) => join(each.parentPath, each.name)).sort()) add(entry);
  }
  return hash.digest('hex');
}

function run(script: string): Promise<boolean> {
  return new Promise((done) => {
    const child = spawn(process.execPath, [...process.execArgv, script], { stdio: ['ignore', 'ignore', 'pipe'] });
    let said = '';
    child.stderr.on('data', (data: Buffer) => (said += data.toString()));
    child.on('close', (code) => {
      if (code !== 0) console.error(`save-start: ${script} FAILED (exit ${code}), so what the game would read may not be this source's:\n${said.slice(-2000)}`);
      done(code === 0);
    });
  });
}

const savedFor = (): string => {
  try {
    return readFileSync(SAVED, 'utf8');
  } catch {
    return '';
  }
};

const started = performance.now();
if (savedFor() === sourceHash()) {
  console.log('save-start: this source is saved for already.');
} else {
  const worked = await Promise.all([run('scripts/save-park-answers.mts'), run('scripts/far-shapes.mts')]);
  if (!worked.every(Boolean)) process.exit(1);
  mkdirSync('.cache', { recursive: true });
  writeFileSync(SAVED, sourceHash());
  console.log(`save-start: the park's answers and the far-away shapes are this source's (${((performance.now() - started) / 1000).toFixed(0)} s).`);
}
