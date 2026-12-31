import type { Page } from 'playwright-core';

/**
 * **What has flown to the Cute-o-dex's button** (`CuteODex.fly`), for the checks. {@link watchFlights} before the page is
 * opened; then {@link flown} waits until nothing more has set off or is waiting for `settleMs` and answers the ids that
 * landed since it was last asked, in order.
 */
export async function watchFlights(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const landed: string[] = ((window as unknown as { landed: string[] }).landed = []);
    new MutationObserver((changes) => {
      for (const { removedNodes } of changes) for (const node of removedNodes) if (node instanceof HTMLElement && node.dataset['find']) landed.push(node.dataset['find']);
    }).observe(document, { childList: true, subtree: true });
  });
}

export async function flown(page: Page, settleMs = 1000, limitMs = 60_000): Promise<string[]> {
  const until = Date.now() + limitMs;
  let quiet = Date.now();
  while (Date.now() - quiet < settleMs && Date.now() < until) {
    const busy = await page.evaluate(() => {
      const dex = (window as unknown as { game?: any }).game?.cuteODex;
      return dex === undefined || dex.flights.length > 0 || document.querySelector('.dex-flight[data-find]') !== null;
    });
    if (busy) quiet = Date.now();
    await page.waitForTimeout(80);
  }
  return page.evaluate(() => (window as unknown as { landed: string[] }).landed.splice(0));
}
