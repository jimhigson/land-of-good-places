/**
 * **`check:prebuilt-park` — does a park file build exactly the park it was
 * solved from?** On one seed: solve it fresh and write its file,
 * hydrate a second process from the file, and compare the two built parks by
 * whole-park digest — with the hydrate process proven to have hydrated rather
 * than re-solved, and a perturbed file proven to digest differently
 * (`scripts/lib/parkFiles.mts` owns all three; `docs/design/PREBUILT-PARKS.md`).
 *
 * Also: the boot reads the park file before any park module loads, because
 * the file names the restart to build and the restart is read at module load
 * (`boot/prebuiltPark.ts`). Proved of `bootstrap.ts`'s static imports, with a
 * control: the game's own entry (`main.ts`) must be caught.
 *
 * **One park, and not the one that ships.** It proves the codec, so it needs a
 * solve and any park will do; it is the one solve the check chain pays for
 * beside `check:stall-accommodate`'s. It was the canonical seed at the restart
 * checked in, until this generator could no longer lay that one out afresh: the
 * Skyride's gentle rule (#1334) turns down every line it finds there, the
 * shipped park having had only its track's heights changed, and the search ran
 * till it was killed at 30 minutes. {@link PROOF_SEED} is one it does lay out.
 *
 * Every checked-in park was proven the same way by `build:parks` when it was
 * solved, and `validate:parks` holds it to this source; this check exists so a
 * change to the codec or to a plan type goes red on the PR that makes it.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { proveParkFile } from './lib/parkFiles.mts';
import { PARK_MODULES_AFTER_FILE, staticImportClosure } from './lib/bootStaticImports.mts';

/** What is solved: laid out at the first go, in 5 to 7 minutes on a busy Mac (30 Dec 2026; seed 12 the same). */
const PROOF_SEED = 0;
const PROOF_RESTART = 0;

{
  const early = staticImportClosure(process.cwd(), 'src/bootstrap.ts');
  const bad = PARK_MODULES_AFTER_FILE.filter((m) => early.includes(m));
  const control = staticImportClosure(process.cwd(), 'src/main.ts');
  if (!PARK_MODULES_AFTER_FILE.every((m) => control.includes(m))) {
    console.error(`check:prebuilt-park: control failed — main.ts's static imports should reach ${PARK_MODULES_AFTER_FILE.join(', ')}`);
    process.exit(1);
  }
  if (bad.length > 0 || !early.includes('src/boot/prebuiltPark.ts')) {
    console.error(
      `check:prebuilt-park: bootstrap.ts loads ${bad.join(', ') || '(no prebuiltPark.ts)'} before the park file names its restart ` +
        `(${early.length} modules load first)`,
    );
    process.exit(1);
  }
  console.log(
    `check:prebuilt-park: boot order ok — ${early.length} modules load before the park file, none of them the park ` +
      `(control: main.ts's ${control.length} do reach it)`,
  );
}

const outDir = mkdtempSync(join(tmpdir(), 'lgp-prebuilt-park-'));
try {
  const proof = await proveParkFile(PROOF_SEED, PROOF_RESTART, outDir, (line) => console.log(line));
  const problems = proof.problems.map((p) => `seed ${PROOF_SEED}: ${p}`);
  const summary =
    `seed ${PROOF_SEED} restart ${PROOF_RESTART} digest ${proof.solved.park} and placement ${proof.solved.layout} both ways; ` +
    `plan ${proof.solved.planCpuMs} ms searched, ${proof.hydrated.planCpuMs} ms hydrated; file ${proof.raw} bytes`;
  process.stderr.write(
    `check:prebuilt-park NOTE: covers seed ${PROOF_SEED} only, a park nobody plays. It does not say whether this source would still solve the ` +
      'checked-in park to the same decisions, or solve it at all: `LGP_SEEDS=<seed> pnpm run build:parks -- --force` does. ' +
      'The checked-in parks are held to this source by validate:parks.\n',
  );
  if (problems.length > 0) {
    for (const problem of problems) console.error(`check:prebuilt-park FAILED: ${problem}`);
    process.exitCode = 1;
  } else {
    console.log(`check:prebuilt-park passed: ${summary}`);
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
