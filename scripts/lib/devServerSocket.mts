import type { BrowserContext } from 'playwright-core';

/**
 * **A checked page keeps the dev server's socket, and nothing can take it away
 * (#852).**
 *
 * Vite's client in the page reloads the page in two cases. One is when its HMR
 * socket closes: it pings the server, finds it up, and calls
 * `location.reload()`, saying so only in the page's own console. The other is
 * when the server tells it to, on any change to a file in the worktree. Either
 * reload throws the page away mid-walk, and the check's next `page.evaluate`
 * dies with "Execution context was destroyed".
 *
 * Measured on 5 Dec 2026, in `check:served-camera-framing-iphone` on a Mac. The
 * Mac was unplugged and then its lid was closed, and `pmset -g log` says
 * "Display is turned off" at 20:54:38. In that same second the iphone page's
 * context was destroyed between "drag down" and "drag up". Nothing else can
 * navigate the page in dev: the game reloads only on a press or through the
 * service worker (off in dev), and every reload the vite *server* sends is
 * logged, and none was. The dead socket was the only way left.
 *
 * A check measures the build it booted, so it has no use for live reload. The
 * socket is therefore mocked: the page opens it and hears "connected", and it
 * is never joined to the server. No lid, network blip, server restart or edited
 * file can close it or send the page a reload.
 *
 * Vite's own ping socket (no token) is left alone, because it is only ever
 * opened after the HMR socket has closed, which can no longer happen.
 */
export async function holdDevServerSocket(context: BrowserContext): Promise<{ readonly held: () => number }> {
  let held = 0;
  await context.routeWebSocket(
    (url) => url.pathname === '/' && url.searchParams.has('token'),
    (socket) => {
      held += 1;
      // What vite's server says first. The client only logs it, but it is the
      // state every page booted against a live server is in.
      socket.send(JSON.stringify({ type: 'connected' }));
    },
  );
  // Returned so a caller can insist its page's socket really was held: if vite
  // ever moves its socket, the route stops matching and the reloads come back
  // with nothing to say so.
  return { held: () => held };
}
