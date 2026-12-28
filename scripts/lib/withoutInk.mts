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

type Pass = {
  armed: unknown;
  backdrop: () => void;
  readonly first: unknown;
  readonly root: { parent: unknown; visible: boolean; children: { visible: boolean }[] };
  picture: () => void;
  render: (renderer: { render: (scene: unknown, camera: unknown) => void }, scene: { add(object: unknown): void }, camera: unknown, backdrop?: () => void) => void;
};

export async function withoutInk(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { InkPass } = (await import(/* @vite-ignore */ '/src/core/inkPass.ts' as string)) as { InkPass: { prototype: Pass } };
    InkPass.prototype.picture = () => undefined;
    // The backdrop still from inside the drawing, as in the game: the water's
    // mirror draws there, and outside it three has no lamps to draw with.
    InkPass.prototype.render = function (this: Pass, renderer, scene, camera, backdrop) {
      this.armed = camera;
      this.backdrop = backdrop ?? (() => undefined);
      if (this.root.parent !== scene) scene.add(this.root);
      for (const child of this.root.children) child.visible = child === this.first;
      this.root.visible = true;
      try {
        renderer.render(scene, camera);
      } finally {
        this.armed = null;
        this.root.visible = false;
      }
    };
  });
}
