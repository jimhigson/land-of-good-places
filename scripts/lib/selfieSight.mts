/**
 * **How much of her head and of the phone is seen on a selfie's way in**, at places round the park: hers and
 * the phone's own pixels, drawn alone and then with everything else in the way. For `check:selfie`.
 */
import type { Page } from 'playwright-core';

export interface Sight {
  readonly place: string;
  /** `[along, her head's share seen, the phone's, or null while it is too small to count]`, a step at a time. */
  readonly steps: readonly (readonly [number, number, number | null])[];
}

/** Steps of the way in: 1.5 s of it. */
const STEPS = 18;

/** `wheel`: only beside the big wheel, or only everywhere else; both if not said. */
export async function selfieSights(page: Page, broken: string, wheel?: boolean): Promise<Sight[]> {
  const places = await page.evaluate(() => {
    const { world, player } = (window as unknown as { game: any }).game;
    // The last: which car the big wheel is stopped with at its launch pad, so that the cars hang in the same places every run.
    const { x: homeX, z: homeZ } = player.position;
    const out: [string, number, number, number?, number?][] = [['the default spawn', homeX, homeZ]];
    // And the last of all: the tallest child, come to stand this far in front of her, where the phone would go (30 Dec 2026).
    for (const away of [1.2, 1.6, 2.2]) out.push([`a child ${away} m before her`, homeX, homeZ, undefined, away]);
    const trees = world.scenery.foliageOccluders;
    for (const i of [16, 40]) out.push([`tree ${i}`, trees[i].footX + Math.cos(trees[i].footX) * 1.6, trees[i].footZ + Math.sin(trees[i].footX) * 1.6]);
    for (const i of [0, 12]) {
      const { from, to, halfWidth } = world.scenery.wallRuns[i];
      const [x, z] = [to[0] - from[0], to[1] - from[1]];
      const off = (halfWidth + 0.7) / Math.hypot(x, z);
      out.push([`wall ${i}`, (from[0] + to[0]) / 2 - z * off, (from[1] + to[1]) / 2 + x * off]);
    }
    for (const id of ['dodgems', 'ferrisWheel']) {
      const { position } = world.anchorPlots.getGroup(id);
      const share = 1 - 6 / Math.hypot(position.x, position.z);
      const [x, z] = [position.x * share, position.z * share];
      if (id === 'ferrisWheel') for (const car of [0, 1, 2, 3]) out.push([`by the ${id}, car ${car} down`, x, z, car]);
      else out.push([`by the ${id}`, x, z]);
    }
    return out;
  });
  const sights: Sight[] = [];
  for (const [place, x, z, car, child] of places) {
    if (wheel !== undefined && wheel !== (car !== undefined)) continue;
    const steps = await page.evaluate(
      async ([x, z, count, broken, car, child]) => {
        const three = '/node_modules/.vite/deps/three.js';
        const T = (await import(three)) as typeof import('three');
        const { game } = window as unknown as { game: any };
        const frames = async (n: number): Promise<void> => {
          for (let i = 0; i < n; i += 1) await new Promise((next) => requestAnimationFrame(next));
        };
        game.enterDebugSpawn(x, z);
        await frames(40);
        if (car !== null) game.world.anchorPlots.standFerrisWheelAt(car);
        await frames(2);
        if (child !== null) {
          const { player, world } = game;
          const tallest = world.npcs.all.reduce((a: any, b: any) => (b.drawnTop > a.drawnTop ? b : a));
          tallest.stepThroughDoor(player.position.x + Math.sin(player.facing) * child, player.position.y, player.position.z + Math.cos(player.facing) * child, player.facing + Math.PI);
          await frames(1);
        }
        game.takeSelfie();
        for (let i = 0; i < 600 && !game.selfie; i += 1) await frames(1);
        const selfie = game.selfie;
        if (!selfie) return null;
        // The park goes on for a selfie; here it stands still, so that what is in the way is what was put there.
        const state = '/src/state/index.ts';
        const { gameStore } = await import(state);
        gameStore.setPaused(true);
        const update = selfie.update.bind(selfie);
        let dt = 0;
        selfie.update = () => {
          update(dt);
          dt = 0;
        };
        selfie.along = 0;
        const fade = game.foliageFade.update.bind(game.foliageFade);
        if (broken === 'straight') {
          selfie.swing = { lead: 0, over: 0, otherWay: false, behind: 1 };
          game.foliageFade.update = () => {};
        }
        const { renderer, scene, aspect } = game.engine;
        const target = new T.WebGLRenderTarget(200, Math.round(200 / aspect));
        const flat = (color: number) => new T.MeshBasicMaterial({ color, fog: false, toneMapped: false, side: T.DoubleSide });
        const [body, head, phone] = [flat(0xffff00), flat(0xff00ff), flat(0x00ffff)];
        const pixels = new Uint8Array(target.width * target.height * 4);
        const draw = (): [number, number] => {
          renderer.clear();
          renderer.render(scene, selfie.camera);
          renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
          let [hers, its] = [0, 0];
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 2]! < 250) continue;
            if (pixels[i]! > 250 && pixels[i + 1]! < 5) hers += 1;
            else if (pixels[i]! < 5 && pixels[i + 1]! > 250) its += 1;
          }
          return [hers, its];
        };
        const steps: [number, number, number | null][] = [];
        for (let i = 0; i <= count; i += 1) {
          dt = i ? 1.5 / count : 0;
          await frames(2);
          const undo: (() => void)[] = [];
          const paint = (root: import('three').Object3D, material: import('three').Material): void =>
            root.traverse((node) => {
              const mesh = node as import('three').Mesh;
              if (!mesh.isMesh) return;
              const was = mesh.material;
              mesh.material = material;
              mesh.layers.enable(5);
              undo.push(() => {
                mesh.material = was;
                mesh.layers.disable(5);
              });
            });
          paint(selfie.heldPhone, phone);
          paint(game.player.model.root, body);
          paint(game.player.model.head, head);
          // What can be seen through hides nothing, and her pets may stand where they like.
          const seeThrough: import('three').Object3D[] = [game.parade.group];
          scene.traverseVisible((node: import('three').Object3D) => {
            const { material } = node as import('three').Mesh;
            if (material && !Array.isArray(material) && material.transparent && material.opacity < 0.9) seeThrough.push(node);
          });
          for (const node of seeThrough) node.visible = false;
          const { background } = scene;
          const { mask } = selfie.camera.layers;
          scene.background = null;
          renderer.shadowMap.autoUpdate = false;
          renderer.setRenderTarget(target);
          renderer.setClearColor(0, 1);
          selfie.camera.layers.set(5);
          const all = draw();
          selfie.camera.layers.mask = mask;
          const seen = draw();
          renderer.setRenderTarget(null);
          renderer.shadowMap.autoUpdate = true;
          scene.background = background;
          for (const back of undo.reverse()) back();
          for (const node of seeThrough) node.visible = true;
          steps.push([selfie.along, all[0] ? seen[0] / all[0] : 0, all[1] > 5 ? seen[1] / all[1] : null]);
        }
        game.foliageFade.update = fade;
        selfie.end();
        gameStore.setPaused(false);
        target.dispose();
        await frames(5);
        return steps;
      },
      [x, z, STEPS, broken, car ?? null, child ?? null] as const,
    );
    if (steps) sights.push({ place, steps });
  }
  return sights;
}
