/**
 * **The park without its outlines**, for a check that asks what the game does,
 * not how it looks. On CI's software graphics the outlines draw everything
 * twice and then the whole screen once more: Keeb-Kerb took 388 ms a frame
 * with them and 202 without (26 Dec 2026; 1.7 and 1.5 on an M4 Pro), and
 * check:keeb-kerb-browser went from 5 minutes to 18.6. Never for a check that judges
 * a picture, counts draws, or counts the programs made.
 *
 * Asked once the game is up: the module is the one the dev server gave it.
 */
import type { Page } from 'playwright-core';

export async function withoutInk(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { InkPass } = (await import(/* @vite-ignore */ '/src/core/inkPass.ts' as string)) as {
      InkPass: { prototype: { render: (renderer: { render: (scene: unknown, camera: unknown) => void }, scene: unknown, camera: unknown, backdrop?: () => void) => void } };
    };
    InkPass.prototype.render = (renderer, scene, camera, backdrop) => {
      backdrop?.();
      renderer.render(scene, camera);
    };
  });
}
