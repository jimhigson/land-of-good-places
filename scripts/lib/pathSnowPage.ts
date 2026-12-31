/** The page half of `check:path-snow`: the running park's own paving, drawn from straight above, dry and snowed on. */
import { AmbientLight, Color, type Mesh, OrthographicCamera, Scene, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { lyingSnow } from '../../src/world/lyingSnow';
import { distanceToPath, PATH_GRAPH } from '../../src/world/pathGraph';

/** Metres a picture is across, and dots. */
const ACROSS = 24;
const DOTS = 480;
/** This far in from the kerb is where feet go, metres. */
const MIDDLE = 0.9;
/** Round a door, a stall or the gate, metres. */
const AT_A_DOOR = 1;

interface Game {
  readonly world: { readonly garden: { readonly group: { getObjectByName(name: string): Mesh | undefined } } };
  readonly engine: { readonly renderer: WebGLRenderer };
}

export interface PathSnow {
  /** Dots of paving, and white ones: of all of it, of its middle, and at doors. */
  readonly all: readonly [number, number];
  readonly middle: readonly [number, number];
  readonly doors: readonly [number, number];
}

function pathSnow(lying: number): PathSnow {
  const { world, engine: { renderer } } = (window as unknown as { game: Game }).game;
  const paving = world.garden.group.getObjectByName('path-surface')!;
  const parent = paving.parent!;
  const scene = new Scene();
  scene.add(paving, new AmbientLight(0xffffff, 2));
  paving.geometry.computeBoundingBox();
  const { min, max } = paving.geometry.boundingBox!;
  const camera = new OrthographicCamera(-ACROSS / 2, ACROSS / 2, ACROSS / 2, -ACROSS / 2, 1, 400);
  camera.up.set(0, 0, -1);
  const target = new WebGLRenderTarget(DOTS, DOTS);
  const before = { target: renderer.getRenderTarget(), snow: lyingSnow.value, clear: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear };
  renderer.setRenderTarget(target);
  renderer.setClearColor(0, 0);
  renderer.autoClear = true;
  const draw = (snow: number): Uint8Array => {
    lyingSnow.value = snow;
    renderer.render(scene, camera);
    const out = new Uint8Array(DOTS * DOTS * 4);
    renderer.readRenderTargetPixels(target, 0, 0, DOTS, DOTS, out);
    return out;
  };
  const doors = PATH_GRAPH.nodes.filter((node) => node.kind !== 'plaza');
  const [all, middle, atDoors] = [[0, 0], [0, 0], [0, 0]] as [[number, number], [number, number], [number, number]];
  for (let cx = min.x + ACROSS / 2; cx < max.x + ACROSS / 2; cx += ACROSS) {
    for (let cz = min.z + ACROSS / 2; cz < max.z + ACROSS / 2; cz += ACROSS) {
      camera.position.set(cx, max.y + 50, cz);
      camera.lookAt(cx, 0, cz);
      camera.updateMatrixWorld();
      const dry = draw(0);
      const snowy = draw(lying);
      for (let i = 0; i < DOTS * DOTS; i += 1) {
        if (dry[i * 4 + 3]! < 128) continue;
        // Blue is what sand has least of and snow the most.
        const white = snowy[i * 4 + 2]! - dry[i * 4 + 2]! > 25 ? 1 : 0;
        all[0] += 1;
        all[1] += white;
        if (i % 7 > 0) continue;
        const x = cx + (((i % DOTS) + 0.5) / DOTS - 0.5) * ACROSS;
        const z = cz - ((Math.floor(i / DOTS) + 0.5) / DOTS - 0.5) * ACROSS;
        const into: [number, number][] = [];
        if (distanceToPath(x, z) < -MIDDLE) into.push(middle);
        if (doors.some((door) => Math.hypot(door.x - x, door.z - z) < AT_A_DOOR)) into.push(atDoors);
        for (const count of into) {
          count[0] += 1;
          count[1] += white;
        }
      }
    }
  }
  parent.add(paving);
  lyingSnow.value = before.snow;
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.clear, before.alpha);
  renderer.autoClear = before.auto;
  target.dispose();
  return { all, middle, doors: atDoors };
}
Object.assign(window, { pathSnow });
