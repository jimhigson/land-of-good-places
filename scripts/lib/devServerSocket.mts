import { appendFileSync } from 'node:fs';
import type { Browser, BrowserContext, BrowserType, LaunchOptions, Page, WebSocketRoute } from 'playwright-core';
import { drawFor, sayDrawing, sayPage, type Draws } from './drawing.mts';

/**
 * **Vite cannot reload a checked page (#852).** Every check served through
 * `with-dev-server` launches its browser here, and the harness refuses a run in
 * which any page's socket was not held. A page that reloads *itself* (the
 * game's own update adoption, a check's `page.reload()`) still does, as it
 * should: only vite's reloads are taken away.
 *
 * Vite's client in the page reloads the page in two cases. One is when its HMR
 * socket closes: it pings the server, finds it up, and calls
 * `location.reload()`, saying so only in the page's own console. The other is
 * when the server tells it to, on any change to a file in the worktree. Either
 * reload throws the page away mid-check, and the check's next `page.evaluate`
 * dies with "Execution context was destroyed".
 *
 * Measured on 5 Dec 2026, in `check:served-camera-framing-iphone` on a Mac. The
 * Mac was unplugged and then its lid was closed, and `pmset -g log` says
 * "Display is turned off" at 20:54:38. In that same second the iphone page's
 * context was destroyed between "drag down" and "drag up". Nothing else can
 * navigate the page in dev: the game reloads only on a press or through the
 * service worker (off in dev), and every reload the vite *server* sends is
 * logged, and none was. The dead socket was the only way left. The same day,
 * 19:05, another session's `check:keeb-kerb-browser` died the same way when a
 * file changed under its server: every served check had the same hole.
 *
 * A check measures the build it booted, so it has no use for live reload. The
 * socket is therefore mocked: the page opens it and hears "connected", and it
 * is never joined to the server. No lid, network blip, server restart or edited
 * file can close it or send the page a reload.
 *
 * Vite's own ping socket (no token) is left alone, because it is only ever
 * opened after the HMR socket has closed, which can no longer happen.
 */
export async function launchServedBrowser(
  type: BrowserType,
  { draws = 'always', ...options }: LaunchOptions & { readonly draws?: Draws } = {},
): Promise<Browser> {
  // The processor draws, as on CI's runners (`drawing.mts`).
  const software = process.env['SWIFTSHADER'] === '1' && type.name() === 'chromium' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];
  const args = (options.args ?? []).filter((arg) => software.length === 0 || !arg.startsWith('--use-angle='));
  const browser = await type.launch({ ...options, args: [...args, ...software] });
  // `browser.newPage()` makes its context through `this.newContext`, so this
  // one override covers both ways a check opens a page.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions) => {
    const context = await newContext(contextOptions);
    holdEveryPage(context);
    await drawFor(context, draws);
    const closeContext = context.close.bind(context);
    context.close = async (closing) => {
      for (const page of context.pages()) await sayPage(page);
      await closeContext(closing);
    };
    return context;
  };
  const close = browser.close.bind(browser);
  browser.close = async (closing) => {
    await sayDrawing(browser);
    await close(closing);
  };
  return browser;
}

/** The harness names a file here; each page's documents and held sockets are written to it, a line each. */
export const SOCKET_LEDGER_ENV = 'SERVED_SOCKET_LEDGER';

const isViteHmrSocket = (url: URL): boolean => url.pathname === '/' && url.searchParams.has('token');

let pagesOpened = 0;

function record(line: string): void {
  const ledger = process.env[SOCKET_LEDGER_ENV];
  if (ledger) appendFileSync(ledger, `${line}\n`);
}

function holdEveryPage(context: BrowserContext): void {
  const ids = new WeakMap<Page, string>();
  const idOf = (page: Page): string => {
    let id = ids.get(page);
    if (!id) ids.set(page, (id = `${process.pid}.${(pagesOpened += 1)}`));
    return id;
  };
  // Per page, not per context, so each page's count is its own. A page this
  // did not open (a popup) gets no route; it still has its documents counted
  // below, so the harness says so rather than passing it.
  const newPage = context.newPage.bind(context);
  context.newPage = async () => {
    const page = await newPage();
    const id = idOf(page);
    await page.routeWebSocket(isViteHmrSocket, (socket) => {
      record(`held ${id}`);
      // What vite's server says first. The client only logs it, but it is the
      // state every page booted against a live server is in.
      socket.send(JSON.stringify({ type: 'connected' }));
      socket.onMessage((message) => sayForwardedConsole(socket, message));
    });
    return page;
  };
  // Every document vite serves loads its client, and the client opens exactly
  // one socket. Counting the documents is what lets the harness insist on
  // exactly one each: none held means vite has moved its socket and the route
  // has silently stopped matching; two means a document reconnected.
  //
  // Counted once the client has *loaded*, not when it is asked for. A document
  // left while its client was still on the way (a navigation or a close
  // straight after the request) never runs it and opens no socket, and
  // counting it blamed its missing socket on a moved one.
  context.on('requestfinished', (request) => {
    let page: Page;
    try {
      if (new URL(request.url()).pathname !== '/@vite/client') return;
      page = request.frame().page();
    } catch {
      return; // A worker's request has no frame; vite's client never comes from one.
    }
    record(`client ${idOf(page)} ${page.url()}`);
  });
}

/**
 * What vite's server would have printed for the page (`server.forwardConsole`,
 * on by default when an agent runs vite). The page now says it to this mock
 * instead, so it is said here, on stderr, or it would be lost.
 */
function sayForwardedConsole(socket: WebSocketRoute, message: string | Buffer): void {
  let payload: { type?: string; event?: string; data?: { type?: string; data?: Record<string, unknown> } };
  try {
    payload = JSON.parse(String(message));
  } catch {
    return;
  }
  if (payload.type !== 'custom' || payload.event !== 'vite:forward-console' || !payload.data) return;
  const { type, data = {} } = payload.data;
  const line =
    type === 'log'
      ? `[page console.${String(data.level)}] ${String(data.message)}`
      : `[page ${String(type)}] ${String(data.name)}: ${String(data.message)}${data.stack ? `\n${String(data.stack)}` : ''}`;
  process.stderr.write(`${line} (${socket.url().split('?')[0]})\n`);
}

/**
 * **The harness's verdict on one command's ledger** — what is wrong, or
 * nothing. A command that served no page through {@link launchServedBrowser}
 * fails too: it is either not a browser check at all, or one that launched its
 * own browser and so has no hold on its socket.
 */
export function socketLedgerComplaints(ledger: string): { complaints: string[]; pages: number; documents: number } {
  const pages = new Map<string, { documents: number; held: number; url: string }>();
  const pageFor = (id: string): { documents: number; held: number; url: string } => {
    let page = pages.get(id);
    if (!page) pages.set(id, (page = { documents: 0, held: 0, url: '' }));
    return page;
  };
  for (const line of ledger.split('\n')) {
    const [what, id, url] = line.split(' ');
    if (!id) continue;
    if (what === 'client') {
      const page = pageFor(id);
      page.documents += 1;
      page.url = url ?? '';
    } else if (what === 'held') pageFor(id).held += 1;
  }
  const complaints: string[] = [];
  let documents = 0;
  for (const [id, page] of pages) {
    documents += page.documents;
    if (page.held !== page.documents) {
      complaints.push(
        `page ${id} (${page.url || 'no document'}): vite's client loaded in ${page.documents} document(s) but ${page.held} socket(s) were held, not one each` +
          (page.held < page.documents
            ? ' — vite has moved its socket, or the page was not opened through context.newPage, so a closed socket or an edited file can make vite reload it mid-check' +
              ' (or, harmlessly, a document was left in the instant between its vite client loading and running)'
            : ' — a document opened a second socket'),
      );
    }
  }
  if (pages.size === 0) {
    complaints.push(
      'no page of the dev server was opened through launchServedBrowser, so nothing held its socket: launch the browser with it',
    );
  }
  return { complaints, pages: pages.size, documents };
}
