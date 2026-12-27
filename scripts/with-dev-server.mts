/**
 * **Serve the game, run some checks against it, stop the server.**
 *
 * ```
 * pnpm run with-dev-server pnpm run check:walking -- pnpm run check:deep-links
 * ```
 *
 * In the gate as every `check:served-*` script (`check:served-walking` alone
 * is ~10 min on the hosted runner's software renderer). Walking and deep links
 * were pulled out once for flakiness, and neither cause was this harness:
 * `check:walking` (#699) tapped a fixed screen spot that, on some seeds, was a
 * tree; `check:deep-links` (#700) most likely lost its Escape to `InputSystem`
 * dropping a key pressed and released inside one frame (unreproduced).
 *
 * Some checks drive a real page: `check:walking` presses arrow keys at a
 * running park, `check:deep-links` opens every deep link. They were written to
 * be pointed at a dev server by hand and so, for weeks, nothing in CI ran them
 * (#526, #693) — they were `check:*` scripts that only ever checked when
 * somebody remembered. This is the missing half: the server, owned by the one
 * process that needs it.
 *
 * - **The dev server, not `vite preview`** — measured, not assumed: these checks
 *   read `window.game`, which `main.ts` exposes only under
 *   `import.meta.env.DEV`. Against a production build every case waits its
 *   full 240 s for a game that is never published and fails on a timeout —
 *   a red run about the harness, not the park.
 * - **Its own port, with `--strictPort`** (CLAUDE.md, "The browser"): a port
 *   collision is loud rather than a silent drift onto the next free one — and
 *   a check pointed at somebody else's server on the default port would be a
 *   green run about the wrong game.
 * - **Stopped by PID**, never by a process-name match, in every exit path.
 *
 * - **Vite cannot reload a checked page (#852).** Every check served here
 *   launches its browser through `launchServedBrowser`
 *   (`lib/devServerSocket.mts`), which holds vite's HMR socket in each page so
 *   that no lid, network blip, server restart or edited file can close it and
 *   make vite reload the page mid-check. This harness insists on it: each
 *   command writes a ledger of the documents that loaded vite's client and the
 *   sockets held for them, and a command passes only if every page had exactly
 *   one held per document. A command that opened no page through it fails too.
 *   A page that reloads *itself* (the game's own update adoption, a check's
 *   `page.reload()`) still does, as intended: only vite's reloads are gone.
 *   And the server watches nothing (`SERVED_CHECKS_NO_WATCH`, read by
 *   `vite.config.ts`), so an edit in the worktree cannot restart it under a
 *   check: a restart's brief outage fails whatever lazy import is in flight.
 *
 * Commands are separated by `--`. Each runs in turn with the URL in the
 * environment variables those checks read; the first failure stops the rest
 * and is this process's exit code.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { SOCKET_LEDGER_ENV, socketLedgerComplaints } from './lib/devServerSocket.mts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/**
 * **A port nobody else is on — asked of the OS, never a fixed number.** It was a
 * fixed 5947, and several agents run `pnpm run check` at once on one Mac: on
 * 11 Nov 2026 this harness's own vite failed `--strictPort` on 5947 ("Port 5947
 * is already in use"), the readiness probe below was answered by *another
 * worktree's* server on that port, and `check:deep-links` ran against that
 * server until it stopped — every later link ERR_CONNECTION_REFUSED, a red run
 * about somebody else's game. The OS hands out a free port (bind to 0, read it,
 * release it); `--strictPort` still makes the rare race on it loud.
 * `SERVED_CHECKS_PORT` pins one by hand.
 */
const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => (port ? resolve(port) : reject(new Error('no free port from the OS'))));
    });
  });
const PORT = process.env.SERVED_CHECKS_PORT ? Number(process.env.SERVED_CHECKS_PORT) : await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
/** A cold dev server answers in a second or two; this is only a backstop. */
const READY_TIMEOUT_MS = 60_000;

const commands: string[][] = [[]];
for (const arg of process.argv.slice(2)) {
  if (arg === '--') commands.push([]);
  else commands.at(-1)!.push(arg);
}
if (commands.some((c) => c.length === 0)) {
  throw new Error('usage: with-dev-server.mts <command...> [-- <command...>]...  (no empty commands)');
}

const say = (line: string): void => {
  process.stdout.write(`[with-dev-server] ${line}\n`);
};

let server: ChildProcess | null = spawn(
  'pnpm',
  ['exec', 'vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  // Unwatched (vite.config.ts reads this): no edit can restart it, or swap modules, under a running check (#852).
  { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'], detached: true, env: { ...process.env, SERVED_CHECKS_NO_WATCH: '1' } },
);
say(`vite dev server pid ${server.pid} on ${BASE}`);

/** Kills the server's whole process group — `pnpm exec` is a wrapper round vite. */
const stopServer = (): void => {
  if (!server?.pid) return;
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
  say(`stopped vite dev server pid ${server.pid}`);
  server = null;
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopServer();
    process.exit(1);
  });
}
server.on('exit', (code) => {
  if (server) {
    say(`vite dev server exited on its own (code ${code}) — is port ${PORT} taken?`);
    server = null;
    process.exit(1);
  }
});

const deadline = Date.now() + READY_TIMEOUT_MS;
for (;;) {
  try {
    const response = await fetch(`${BASE}/`);
    if (response.ok) break;
  } catch {
    // Not listening yet.
  }
  if (Date.now() > deadline) {
    stopServer();
    throw new Error(`vite dev server did not answer on ${BASE} within ${READY_TIMEOUT_MS / 1000} s`);
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
}
// And it must be OUR server that answered: a vite that lost `--strictPort` exits within a second of starting,
// and the probe above can be answered meanwhile by whoever does hold the port.
await new Promise((resolve) => setTimeout(resolve, 1500));
if (!server || server.exitCode !== null) {
  throw new Error(`the vite dev server this harness started is not running — whatever answered on ${BASE} is somebody else's`);
}
say(`serving ${BASE}`);

/**
 * **The canonical park, asked for before any check asks for it.** The dev
 * server answers from the checked-in `parks/` (`scripts/lib/dev-parks.mjs`),
 * so this is instant; it stays as the one place a broken tree — a missing
 * park, a file out of step with its manifest line — fails by name, with the
 * server's own instruction, rather than as a timeout in whichever check loaded
 * a page first. (It used to wait up to 40 minutes here, for the dev server to
 * *solve* the seed after any source change: 611 s and 675 s for seeds 5 and 12
 * on 26 Oct 2026. Nothing solves on request any more.)
 */
const warmStarted = Date.now();
{
  const response = await fetch(`${BASE}/parks/${CANONICAL_PARK_SEED}.json`, { signal: AbortSignal.timeout(READY_TIMEOUT_MS) }).catch(
    (error: unknown) => {
      stopServer();
      throw new Error(`park seed ${CANONICAL_PARK_SEED} did not come from ${BASE}/parks/${CANONICAL_PARK_SEED}.json: ${String(error)}`);
    },
  );
  if (!response.ok) {
    const why = (await response.text()).slice(0, 600);
    stopServer();
    throw new Error(`park seed ${CANONICAL_PARK_SEED} did not come from ${BASE}/parks/${CANONICAL_PARK_SEED}.json — HTTP ${response.status}: ${why}`);
  }
  await response.arrayBuffer();
}
say(`park seed ${CANONICAL_PARK_SEED} served from the checked-in parks in ${Date.now() - warmStarted} ms`);

let exitCode = 0;
const ledgers = mkdtempSync(join(tmpdir(), 'served-sockets-'));
for (const [index, command] of commands.entries()) {
  say(`running: ${command.join(' ')}`);
  const ledger = join(ledgers, `${index}.ledger`);
  writeFileSync(ledger, '');
  const result = spawnSync(command[0]!, command.slice(1), {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      [SOCKET_LEDGER_ENV]: ledger,
      CHECK_WALKING_URL: BASE,
      CHECK_DEEP_LINKS_URL: BASE,
      CHECK_BOOK_READER_URL: BASE,
      CHECK_KEEB_KERB_URL: BASE,
      CHECK_MENU_REACH_URL: BASE,
      CHECK_RENDER_BUDGET_URL: BASE,
      CHECK_STATIC_FREEZE_URL: BASE,
      // check:dom-churn reads this one; without it the check falls back to
      // port 5173 and measures nothing, or somebody else's game.
      CHECK_DOM_CHURN_URL: BASE,
      // The same hole, found at integration: check:cull-audit reads this one.
      CHECK_CULL_AUDIT_URL: BASE,
      CHECK_NO_MIDWALK_LINKS_URL: BASE,
      CHECK_TAP_OPEN_GROUND_URL: BASE,
      CHECK_MAP_INDOORS_URL: BASE,
      CHECK_MAP_WALK_ANYWHERE_URL: BASE,
      CHECK_CAMERA_FRAMING_URL: BASE,
      CHECK_CLAW_MACHINE_URL: BASE,
      CHECK_SELFIE_URL: BASE,
      CHECK_ICON_OUTLINES_URL: BASE,
    },
  });
  if (result.status !== 0) {
    say(`FAILED: ${command.join(' ')} (exit ${result.status ?? result.signal})`);
    exitCode = result.status ?? 1;
    break;
  }
  // Said on every run, so the cover is heard: how many pages and documents had their socket held (#852).
  const sockets = socketLedgerComplaints(readFileSync(ledger, 'utf8'));
  if (sockets.complaints.length > 0) {
    for (const complaint of sockets.complaints) say(`vite's socket: ${complaint} (#852, scripts/lib/devServerSocket.mts)`);
    say(`FAILED: ${command.join(' ')} — not every page's dev-server socket was held`);
    exitCode = 1;
    break;
  }
  say(
    `vite's socket held in all ${sockets.pages} page(s), one for each of their ${sockets.documents} document(s): ` +
      'no closed socket or edited file could make vite reload them',
  );
}
rmSync(ledgers, { recursive: true, force: true });

stopServer();
process.exit(exitCode);
